import { z } from "zod";
import { getMeta, setMeta, type KioskDB } from "./dexie";

// Client for API-2 (GET /api/v1/sync/catalog). The route handler ships in Phase 5.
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

export const catalogResponseSchema = z.union([
  z.object({ version: z.number().int(), changed: z.literal(false) }),
  z.object({
    version: z.number().int(),
    changed: z.literal(true),
    catalog: catalogSchema,
    /** ingredientId -> stock on hand at the server */
    stock: z.record(z.string(), z.number()),
    /** gcashQr: data URL (data:image/png;base64,...) or bare base64, or null. */
    settings: z.object({ gcashQr: z.string().nullable(), shopName: z.string() }),
  }),
]);

export type CatalogResponse = z.infer<typeof catalogResponseSchema>;
export type FullCatalog = Extract<CatalogResponse, { changed: true }>;

export type FetchResult =
  | { status: "ok"; data: CatalogResponse }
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
  const parsed = catalogResponseSchema.safeParse(await res.json().catch(() => null));
  return parsed.success ? { status: "ok", data: parsed.data } : { status: "error" };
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
      await db.stock.bulkPut(
        Object.entries(stock).map(([ingredientId, qty]) => ({ ingredientId, qty })),
      );
      await db.settings.bulkPut([
        { key: "shopName", value: settings.shopName },
        { key: "gcashQr", value: settings.gcashQr },
      ]);
      await setMeta(db, "catalogVersion", data.version);
      await setMeta(db, "lastSync", Date.now());
    },
  );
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
  if (!result.data.changed) {
    await setMeta(db, "lastSync", Date.now());
    return "unchanged";
  }
  await storeCatalog(db, result.data);
  return "updated";
}
