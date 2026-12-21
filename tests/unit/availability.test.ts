import { describe, expect, it } from "vitest";
import {
  addonAvailable,
  availableStock,
  checkCart,
  productAvailable,
  RAN_OUT,
  toLines,
  toStockCatalog,
  variantAvailable,
} from "@/lib/sync/availability";
import type { CartRow, LocalMovementRow, StockRow } from "@/lib/sync/dexie";
import { ADDON, apiCatalog, INGREDIENT, VARIANT } from "../fixtures/catalog";

const { products, recipes, addons } = apiCatalog.catalog;
const catalog = toStockCatalog(products, recipes, addons);
const strawberry = products[0]!;

const snapshot = (overrides: Record<string, number> = {}): StockRow[] =>
  Object.entries({ ...apiCatalog.stock, ...overrides }).map(([ingredientId, qty]) => ({
    ingredientId,
    qty,
  }));

const sale = (ingredientId: string, qtyDelta: number): LocalMovementRow => ({
  orderId: "o1",
  ingredientId,
  qtyDelta,
  reason: "sale",
});

const line = (variantId: string, qty = 1, addonIds: string[] = []): CartRow => ({
  id: crypto.randomUUID(),
  variantId,
  productName: "x",
  size: "M",
  unitPriceCentavos: 4900,
  qty,
  addons: addonIds.map((id) => ({ id, name: id, priceCentavos: 1000 })),
  addedAt: 0,
});

describe("availability (ADR-3, FAIL-5)", () => {
  it("TEST-4: snapshot 200 ml base minus pending 180 ml sale makes size M unavailable", () => {
    const stock = availableStock(snapshot({ [INGREDIENT.lemonadeBase]: 200 }), [
      sale(INGREDIENT.lemonadeBase, -180),
    ]);
    expect(stock[INGREDIENT.lemonadeBase]).toBe(20);
    expect(variantAvailable(VARIANT.strawberryM, [], [], catalog, stock)).toBe(false);
    expect(productAvailable(strawberry, [], catalog, stock)).toBe(false);
  });

  it("stock exactly equal to the recipe need is available", () => {
    const stock = availableStock(snapshot({ [INGREDIENT.lemonadeBase]: 180 }), []);
    expect(variantAvailable(VARIANT.strawberryM, [], [], catalog, stock)).toBe(true);
    expect(variantAvailable(VARIANT.strawberryL, [], [], catalog, stock)).toBe(false);
    expect(productAvailable(strawberry, [], catalog, stock)).toBe(true);
  });

  it("add-on shortage disables only that add-on", () => {
    const stock = availableStock(snapshot({ [INGREDIENT.nata]: 0 }), []);
    expect(addonAvailable(ADDON.nata, VARIANT.strawberryM, [], [], catalog, stock)).toBe(false);
    expect(addonAvailable(ADDON.jelly, VARIANT.strawberryM, [], [], catalog, stock)).toBe(true);
    expect(variantAvailable(VARIANT.strawberryM, [], [], catalog, stock)).toBe(true);
  });

  it("counts what is already in the cart", () => {
    const stock = availableStock(snapshot({ [INGREDIENT.cupM]: 2 }), []);
    const cart = toLines([line(VARIANT.classicM, 2)]);
    expect(variantAvailable(VARIANT.strawberryM, [], cart, catalog, stock)).toBe(false);
    expect(variantAvailable(VARIANT.strawberryL, [], cart, catalog, stock)).toBe(true);
  });

  it('cart re-check returns "Ran out while ordering" when stock dropped after adding', () => {
    const cart = [line(VARIANT.strawberryM, 1, [ADDON.nata, ADDON.jelly])];
    expect(checkCart(cart, catalog, availableStock(snapshot(), []))).toBeNull();
    const after = availableStock(snapshot(), [sale(INGREDIENT.jelly, -10)]);
    expect(checkCart(cart, catalog, after)).toBe(RAN_OUT);
  });

  it("blocks a cart line whose variant left the catalog", () => {
    const smaller = toStockCatalog([products[1]!], recipes, addons);
    const msg = checkCart([line(VARIANT.strawberryM)], smaller, availableStock(snapshot(), []));
    expect(msg).toMatch(/no longer on the menu/);
  });

  it("availability is rebuilt from snapshot + pending after each order and after sync clears pending", () => {
    const snap = snapshot({ [INGREDIENT.cupM]: 1 });
    expect(variantAvailable(VARIANT.classicM, [], [], catalog, availableStock(snap, []))).toBe(
      true,
    );
    const pending = [sale(INGREDIENT.cupM, -1), sale(INGREDIENT.lemonadeBase, -180)];
    expect(variantAvailable(VARIANT.classicM, [], [], catalog, availableStock(snap, pending))).toBe(
      false,
    );
    // Phase 5 removes synced movements and a fresh snapshot already includes the sale.
    const restocked = snapshot({ [INGREDIENT.cupM]: 50 });
    expect(variantAvailable(VARIANT.classicM, [], [], catalog, availableStock(restocked, []))).toBe(
      true,
    );
  });
});
