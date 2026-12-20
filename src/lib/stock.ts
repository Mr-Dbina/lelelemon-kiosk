import type { PrismaClient } from "@prisma/client";

// Pure stock logic shared by kiosk and server. Stock is always SUM(qty_delta) over the ledger.
// Quantities follow NUMERIC(12,3), so sums are rounded to 3 decimals to drop float noise.

export type IngredientQty = { ingredientId: string; qty: number };

export type StockCatalog = {
  /** variantId -> recipe rows */
  recipes: Record<string, IngredientQty[]>;
  /** addonId -> ingredient consumed per add-on per drink */
  addons: Record<string, { ingredientId: string; qtyPerAddon: number }>;
};

export type CartLine = { variantId: string; qty: number; addonIds: string[] };

export type Movement = { ingredientId: string; qtyDelta: number };

/** ingredientId -> amount on hand */
export type StockLevels = Record<string, number>;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

function add(totals: Map<string, number>, ingredientId: string, qty: number) {
  totals.set(ingredientId, round3((totals.get(ingredientId) ?? 0) + qty));
}

/** Total ingredient need for a cart, one entry per ingredient (drinks and add-ons aggregated). */
export function expandCart(lines: CartLine[], catalog: StockCatalog): Map<string, number> {
  const need = new Map<string, number>();
  for (const line of lines) {
    const recipe = catalog.recipes[line.variantId];
    if (!recipe) throw new Error(`Unknown variant ${line.variantId}`);
    for (const row of recipe) add(need, row.ingredientId, row.qty * line.qty);
    for (const addonId of line.addonIds) {
      const addon = catalog.addons[addonId];
      if (!addon) throw new Error(`Unknown add-on ${addonId}`);
      add(need, addon.ingredientId, addon.qtyPerAddon * line.qty);
    }
  }
  return need;
}

/** Negative sale movements, one per ingredient, ready for the ledger (FR-7). */
export function saleMovements(lines: CartLine[], catalog: StockCatalog): Movement[] {
  return [...expandCart(lines, catalog)].map(([ingredientId, qty]) => ({
    ingredientId,
    qtyDelta: -qty,
  }));
}

/** Snapshot plus movements not yet in it (pending local sales are negative), FAIL-5. */
export function netStock(snapshot: StockLevels, pending: Movement[]): StockLevels {
  const net = { ...snapshot };
  for (const m of pending) net[m.ingredientId] = round3((net[m.ingredientId] ?? 0) + m.qtyDelta);
  return net;
}

/** True when stock covers the whole cart; exactly enough counts as available. */
export function isAvailable(lines: CartLine[], catalog: StockCatalog, stock: StockLevels): boolean {
  for (const [ingredientId, qty] of expandCart(lines, catalog)) {
    if ((stock[ingredientId] ?? 0) < qty) return false;
  }
  return true;
}

export type RestockInput = { ingredientId: string; stock: number; used7d: number };
export type RestockRow = RestockInput & { daysRemaining: number | null };

/** US-8 / TEST-9: out of stock first, then fewest days remaining, then no sales (null) last. */
export function sortRestock(rows: RestockInput[]): RestockRow[] {
  const rank = (r: RestockRow) => (r.stock <= 0 ? 0 : r.daysRemaining === null ? 2 : 1);
  return rows
    .map((r) => ({ ...r, daysRemaining: r.used7d > 0 ? r.stock / (r.used7d / 7) : null }))
    .sort((a, b) => rank(a) - rank(b) || (a.daysRemaining ?? 0) - (b.daysRemaining ?? 0));
}

/** Server-side stock per ingredient: SUM(qty_delta) grouped in SQL. Ingredients without movements are absent (0). */
export async function getStockLevels(db: PrismaClient): Promise<StockLevels> {
  const rows = await db.stockMovement.groupBy({ by: ["ingredientId"], _sum: { qtyDelta: true } });
  return Object.fromEntries(rows.map((r) => [r.ingredientId, r._sum.qtyDelta?.toNumber() ?? 0]));
}
