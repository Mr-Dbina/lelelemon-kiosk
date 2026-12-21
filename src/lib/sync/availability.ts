import {
  isAvailable,
  netStock,
  type CartLine,
  type StockCatalog,
  type StockLevels,
} from "@/lib/stock";
import type { AddonRow, CartRow, LocalMovementRow, ProductRow, RecipeRow, StockRow } from "./dexie";

// ADR-3 / FAIL-5: available = snapshot[ingredient] − pending local sales >= need.
// Pure functions over Dexie rows; recipe math lives in lib/stock.ts.

/** Every catalog variant gets a recipe entry (possibly empty) so unknown ids stay detectable. */
export function toStockCatalog(
  products: ProductRow[],
  recipes: RecipeRow[],
  addons: AddonRow[],
): StockCatalog {
  const byVariant: StockCatalog["recipes"] = {};
  for (const p of products) for (const v of p.variants) byVariant[v.id] = [];
  for (const r of recipes)
    byVariant[r.variantId]?.push({ ingredientId: r.ingredientId, qty: r.qty });
  return {
    recipes: byVariant,
    addons: Object.fromEntries(
      addons.map((a) => [a.id, { ingredientId: a.ingredientId, qtyPerAddon: a.qtyPerAddon }]),
    ),
  };
}

/** Stock the kiosk may still sell: server snapshot minus sales not yet synced. */
export function availableStock(snapshot: StockRow[], pending: LocalMovementRow[]): StockLevels {
  return netStock(Object.fromEntries(snapshot.map((s) => [s.ingredientId, s.qty])), pending);
}

export const toLines = (cart: CartRow[]): CartLine[] =>
  cart.map((c) => ({ variantId: c.variantId, qty: c.qty, addonIds: c.addons.map((a) => a.id) }));

/** Cart lines whose variant or add-on is no longer in the catalog (e.g. removed after refresh). */
export function missingLines(cart: CartRow[], catalog: StockCatalog): CartRow[] {
  return cart.filter(
    (c) => !catalog.recipes[c.variantId] || c.addons.some((a) => !catalog.addons[a.id]),
  );
}

/** True when the cart plus `extra` can all be made from `stock`. */
export function fits(
  cart: CartLine[],
  extra: CartLine | null,
  catalog: StockCatalog,
  stock: StockLevels,
): boolean {
  const lines = extra ? [...cart, extra] : cart;
  if (lines.some((l) => !catalog.recipes[l.variantId])) return false;
  if (lines.some((l) => l.addonIds.some((id) => !catalog.addons[id]))) return false;
  return isAvailable(lines, catalog, stock);
}

/** One more of this variant (with add-ons) fits on top of the current cart. */
export function variantAvailable(
  variantId: string,
  addonIds: string[],
  cart: CartLine[],
  catalog: StockCatalog,
  stock: StockLevels,
): boolean {
  return fits(cart, { variantId, qty: 1, addonIds }, catalog, stock);
}

/** Add-on toggle: the chosen drink with this add-on (plus ones already picked) still fits. */
export function addonAvailable(
  addonId: string,
  variantId: string,
  pickedAddonIds: string[],
  cart: CartLine[],
  catalog: StockCatalog,
  stock: StockLevels,
): boolean {
  const ids = pickedAddonIds.includes(addonId) ? pickedAddonIds : [...pickedAddonIds, addonId];
  return variantAvailable(variantId, ids, cart, catalog, stock);
}

/** A drink card is available when at least one size can be made. */
export function productAvailable(
  product: ProductRow,
  cart: CartLine[],
  catalog: StockCatalog,
  stock: StockLevels,
): boolean {
  return product.variants.some((v) => variantAvailable(v.id, [], cart, catalog, stock));
}

export const RAN_OUT = "Ran out while ordering";

/** Final check at Complete order (FAIL-5). Returns the blocking message, or null when OK. */
export function checkCart(
  cart: CartRow[],
  catalog: StockCatalog,
  stock: StockLevels,
): string | null {
  if (cart.length === 0) return "Cart is empty";
  if (missingLines(cart, catalog).length > 0) return "A drink in the cart is no longer on the menu";
  return isAvailable(toLines(cart), catalog, stock) ? null : RAN_OUT;
}
