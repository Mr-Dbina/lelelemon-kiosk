import { db } from "@/lib/db";
import { requireKioskKey } from "@/lib/api/kiosk-auth";
import { limitSync } from "@/lib/api/rate-limit";
import { loadCatalog, loadStock } from "@/lib/sync/server";
import type { CatalogResponse } from "@/lib/sync/catalog";

export const dynamic = "force-dynamic";

const SHOP_NAME = "Lelelemon";

// API-2: catalog, stock snapshot and settings for the kiosk. Body matches catalogResponseSchema
// (src/lib/sync/catalog.ts). Stock is returned even when the catalog version is unchanged, since every
// sale and restock moves it without bumping the version.
export async function GET(req: Request) {
  const denied = requireKioskKey(req) ?? limitSync(req);
  if (denied) return denied;

  const { catalogVersion: version } = await db.settings.findUniqueOrThrow({
    where: { id: 1 },
    select: { catalogVersion: true },
  });
  const known = new URL(req.url).searchParams.get("version");
  const headers = { "cache-control": "no-store" };

  if (known !== null && Number(known) === version) {
    const ingredients = await db.ingredient.findMany({ select: { id: true } });
    const stock = await loadStock(ingredients.map((i) => i.id));
    return Response.json({ version, changed: false, stock } satisfies CatalogResponse, { headers });
  }

  const [catalog, settings] = await Promise.all([
    loadCatalog(),
    db.settings.findUniqueOrThrow({
      where: { id: 1 },
      select: { gcashQr: true, gcashQrMime: true },
    }),
  ]);
  const stock = await loadStock(catalog.ingredients.map((i) => i.id));
  const gcashQr =
    settings.gcashQr && settings.gcashQrMime
      ? `data:${settings.gcashQrMime};base64,${Buffer.from(settings.gcashQr).toString("base64")}`
      : null;
  const body: CatalogResponse = {
    version,
    changed: true,
    catalog,
    stock,
    // shopName is fixed; still sent so kiosks running an older cached bundle (which require it) keep syncing.
    settings: { gcashQr, shopName: SHOP_NAME },
  };
  return Response.json(body, { headers });
}
