import { describe, expect, it } from "vitest";
import {
  expandCart,
  getStockLevels,
  isAvailable,
  netStock,
  saleMovements,
  sortRestock,
} from "@/lib/stock";
import { ADDON, INGREDIENT, VARIANT, stockCatalog } from "../fixtures/catalog";

describe("recipe expansion", () => {
  it("TEST-2: Lemon Soda Strawberry M + nata deducts the recipe and add-on", () => {
    const movements = saleMovements(
      [{ variantId: VARIANT.strawberryM, qty: 1, addonIds: [ADDON.nata] }],
      stockCatalog,
    );
    expect(movements).toEqual([
      { ingredientId: INGREDIENT.cupM, qtyDelta: -1 },
      { ingredientId: INGREDIENT.lemonadeBase, qtyDelta: -180 },
      { ingredientId: INGREDIENT.flavorStrawberry, qtyDelta: -30 },
      { ingredientId: INGREDIENT.nata, qtyDelta: -1 },
    ]);
  });

  it("aggregates the same ingredient across lines into one movement", () => {
    const movements = saleMovements(
      [
        { variantId: VARIANT.strawberryM, qty: 2, addonIds: [ADDON.nata, ADDON.jelly] },
        { variantId: VARIANT.classicM, qty: 1, addonIds: [ADDON.nata] },
      ],
      stockCatalog,
    );
    expect(movements).toEqual([
      { ingredientId: INGREDIENT.cupM, qtyDelta: -3 },
      { ingredientId: INGREDIENT.lemonadeBase, qtyDelta: -540 },
      { ingredientId: INGREDIENT.flavorStrawberry, qtyDelta: -60 },
      { ingredientId: INGREDIENT.nata, qtyDelta: -3 },
      { ingredientId: INGREDIENT.jelly, qtyDelta: -2 },
    ]);
  });

  it("rejects unknown variants and add-ons", () => {
    expect(() => expandCart([{ variantId: "nope", qty: 1, addonIds: [] }], stockCatalog)).toThrow(
      /variant/,
    );
    expect(() =>
      expandCart([{ variantId: VARIANT.classicM, qty: 1, addonIds: ["nope"] }], stockCatalog),
    ).toThrow(/add-on/);
  });
});

describe("availability", () => {
  const plenty = {
    [INGREDIENT.cupM]: 100,
    [INGREDIENT.flavorStrawberry]: 1000,
    [INGREDIENT.nata]: 10,
    [INGREDIENT.jelly]: 10,
  };
  const pendingSale = [{ ingredientId: INGREDIENT.lemonadeBase, qtyDelta: -180 }];
  const classicM = [{ variantId: VARIANT.classicM, qty: 1, addonIds: [] }];

  it("TEST-4: snapshot minus pending sales leaves too little base", () => {
    const stock = netStock({ ...plenty, [INGREDIENT.lemonadeBase]: 200 }, pendingSale);
    expect(stock[INGREDIENT.lemonadeBase]).toBe(20);
    expect(isAvailable(classicM, stockCatalog, stock)).toBe(false);
  });

  it("TEST-4: exactly the required amount counts as available", () => {
    const stock = netStock({ ...plenty, [INGREDIENT.lemonadeBase]: 360 }, pendingSale);
    expect(isAvailable(classicM, stockCatalog, stock)).toBe(true);
  });

  it("checks add-on stock together with drink stock", () => {
    const line = [{ variantId: VARIANT.strawberryM, qty: 1, addonIds: [ADDON.nata, ADDON.jelly] }];
    const stock = { ...plenty, [INGREDIENT.lemonadeBase]: 1000 };
    expect(isAvailable(line, stockCatalog, stock)).toBe(true);
    expect(isAvailable(line, stockCatalog, { ...stock, [INGREDIENT.jelly]: 0 })).toBe(false);
  });

  it("treats an ingredient missing from the snapshot as zero", () => {
    expect(isAvailable(classicM, stockCatalog, {})).toBe(false);
    expect(netStock({}, pendingSale)).toEqual({ [INGREDIENT.lemonadeBase]: -180 });
  });
});

describe("getStockLevels", () => {
  it("maps the SQL ledger sum per ingredient, a null sum counting as 0", async () => {
    const db = {
      stockMovement: {
        groupBy: async () => [
          { ingredientId: "a", _sum: { qtyDelta: { toNumber: () => 12.5 } } },
          { ingredientId: "b", _sum: { qtyDelta: null } },
        ],
      },
    } as unknown as Parameters<typeof getStockLevels>[0];
    expect(await getStockLevels(db)).toEqual({ a: 12.5, b: 0 });
  });
});

describe("restock sort", () => {
  it("TEST-9: out of stock first, then days remaining ascending, zero sales last", () => {
    const sorted = sortRestock([
      { ingredientId: "no-sales", stock: 50, used7d: 0 },
      { ingredientId: "slow", stock: 70, used7d: 7 }, // 70 days
      { ingredientId: "negative", stock: -5, used7d: 14 },
      { ingredientId: "fast", stock: 10, used7d: 70 }, // 1 day
      { ingredientId: "empty", stock: 0, used7d: 0 },
    ]);
    expect(sorted.map((r) => r.ingredientId)).toEqual([
      "negative",
      "empty",
      "fast",
      "slow",
      "no-sales",
    ]);
    expect(sorted.find((r) => r.ingredientId === "fast")?.daysRemaining).toBe(1);
    expect(sorted.find((r) => r.ingredientId === "no-sales")?.daysRemaining).toBeNull();
  });
});
