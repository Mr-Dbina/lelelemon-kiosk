import { z } from "zod";
import { clockSkewMs } from "./clock";
import { getMeta, setMeta, type KioskDB } from "./dexie";

// Zod's JIT probes `new Function`, which the CSP (no 'unsafe-eval') blocks and reports as a
// violation. The interpreter is fast enough for these payloads.
z.config({ jitless: true });

// Client for API-2 (GET /api/v1/sync/catalog).
// The kiosk key comes only from SCR-12 input stored in meta.appKey; never logged, never in env.

const centavos = z.number().int().min(0).max(10_000_000);
const qty = z.number().positive();

const catalogSchema = z.object({
  series: z.array(
    z.object({ id: z.string(), name: z.string(), slug: z.string(), sortOrder: z.number().int() }),
  ),
  products: z.array(
    z.object({
      id: z.string(),
      seriesId: z.string(),
      name: z.string(),
      sortOrder: z.number().int(),
      variants: z.array(
        z.object({ id: z.string(), size: z.enum(["M", "L"]), priceCentavos: centavos }),
      ),
      // Only raster data URLs: nothing that could load a remote or scriptable image.
      image: z
        .string()
        .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/)
        .nullable()
        .optional(),
    }),
  ),
  ingredients: z.array(z.object({ id: z.string(), name: z.string(), unit: z.string() })),
  recipes: z.array(z.object({ variantId: z.string(), ingredientId: z.string(), qty })),
  addons: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      priceCentavos: centavos,
      ingredientId: z.string(),
      qtyPerAddon: qty,
      sortOrder: z.number().int(),
    }),
  ),
});

/** ingredientId -> stock on hand at the server. Sent on every pull: sales and restocks move it without a version bump. */
const stockSchema = z.record(z.string(), z.number());

export const catalogResponseSchema = z.union([
  z.object({ version: z.number().int(), changed: z.literal(false), stock: stockSchema }),
  z.object({
    version: z.number().int(),
    changed: z.literal(true),
    catalog: catalogSchema,
    stock: stockSchema,
    /** gcashQr: data URL (data:image/png;base64,...) or bare base64, or null. */
    settings: z.object({ gcashQr: z.string().nullable(), shopName: z.string().optional() }),
  }),
]);

export type CatalogResponse = z.infer<typeof catalogResponseSchema>;
export type FullCatalog = Extract<CatalogResponse, { changed: true }>;

export type FetchResult =
  | { status: "ok"; data: CatalogResponse; skewMs: number | null }
  | { status: "unauthorized" }
  | { status: "offline" }
  | { status: "error" };

export const MIN_KEY_LENGTH = 16;

export async function fetchCatalog(key: string, version?: number): Promise<FetchResult> {
  const query = version === undefined ? "" : `?version=${version}`;
  let res: Response;
  try {
    res = await fetch(`/api/v1/sync/catalog${query}`, {
      headers: { "x-kiosk-key": key },
      cache: "no-store",
    });
  } catch {
    return { status: "offline" };
  }
  if (res.status === 401) return { status: "unauthorized" };
  if (!res.ok) return { status: "error" };
  const skewMs = clockSkewMs(res.headers.get("date"));
  const parsed = catalogResponseSchema.safeParse(await res.json().catch(() => null));
  return parsed.success ? { status: "ok", data: parsed.data, skewMs } : { status: "error" };
}

/** Replaces catalog, stock snapshot and settings in one transaction. Cart, outbox and local movements are untouched. */
export async function storeCatalog(db: KioskDB, data: FullCatalog) {
  const { catalog, stock, settings } = data;
  await db.transaction(
    "rw",
    [db.series, db.products, db.ingredients, db.recipes, db.addons, db.stock, db.settings, db.meta],
    async () => {
      await Promise.all(
        [db.series, db.products, db.ingredients, db.recipes, db.addons, db.stock].map((t) =>
          t.clear(),
        ),
      );
      await db.series.bulkPut(catalog.series);
      await db.products.bulkPut(catalog.products);
      await db.ingredients.bulkPut(catalog.ingredients);
      await db.recipes.bulkPut(catalog.recipes);
      await db.addons.bulkPut(catalog.addons);
      await putStock(db, stock);
      // clear() also drops the shopName row older bundles stored.
      await db.settings.clear();
      await db.settings.put({ key: "gcashQr", value: settings.gcashQr });
      await setMeta(db, "catalogVersion", data.version);
      await setMeta(db, "lastSync", Date.now());
    },
  );
}

const putStock = (db: KioskDB, stock: Record<string, number>) =>
  db.stock.bulkPut(Object.entries(stock).map(([ingredientId, qty]) => ({ ingredientId, qty })));

/** Replaces only the stock snapshot (version unchanged). */
async function storeStock(db: KioskDB, stock: Record<string, number>) {
  await db.transaction("rw", [db.stock, db.meta], async () => {
    await db.stock.clear();
    await putStock(db, stock);
    await setMeta(db, "lastSync", Date.now());
  });
}

export type ConnectResult = "connected" | "too-short" | "rejected" | "offline" | "error";

/** SCR-12: test the key against API-2; on 200 store key and full catalog. */
export async function connect(db: KioskDB, rawKey: string): Promise<ConnectResult> {
  const key = rawKey.trim();
  if (key.length < MIN_KEY_LENGTH) return "too-short";
  const result = await fetchCatalog(key);
  if (result.status === "unauthorized") return "rejected";
  if (result.status !== "ok") return result.status;
  // No version sent, so the server must return the full catalog.
  if (!result.data.changed) return "error";
  await storeCatalog(db, result.data);
  await setMeta(db, "appKey", key);
  return "connected";
}

export type RefreshResult =
  "updated" | "unchanged" | "unauthorized" | "offline" | "error" | "no-key";

/** Pulls the catalog if its version changed. A 401 clears the key (back to SCR-12) but keeps the outbox. */
export async function refreshCatalog(db: KioskDB): Promise<RefreshResult> {
  const key = await getMeta(db, "appKey");
  if (!key) return "no-key";
  const result = await fetchCatalog(key, await getMeta(db, "catalogVersion"));
  if (result.status === "unauthorized") {
    await db.meta.delete("appKey");
    return "unauthorized";
  }
  if (result.status !== "ok") return result.status;
  // FAIL-12: refreshed only on a good response, so offline never raises or clears the banner.
  await setMeta(db, "clockSkewMs", result.skewMs);
  if (!result.data.changed) {
    await storeStock(db, result.data.stock);
    return "unchanged";
  }
  await storeCatalog(db, result.data);
  return "updated";
}
