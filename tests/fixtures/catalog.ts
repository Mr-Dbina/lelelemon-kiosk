import type { StockCatalog } from "@/lib/stock";

// Deterministic fixture catalog (Doc 4 Section 10.3): 1 series, 2 products, 4 variants,
// 6 ingredients, 2 add-ons. Quantities follow the Doc 4 10.1 recipe rule.

export const SERIES_ID = "00000000-0000-4000-8000-000000000001";

export const PRODUCT = {
  strawberry: "00000000-0000-4000-8000-000000000101", // Lemon Soda Strawberry
  classic: "00000000-0000-4000-8000-000000000102", // Classic Sugar-Free Lemonade (cup + base only)
} as const;

export const VARIANT = {
  strawberryM: "00000000-0000-4000-8000-000000000201",
  strawberryL: "00000000-0000-4000-8000-000000000202",
  classicM: "00000000-0000-4000-8000-000000000203",
  classicL: "00000000-0000-4000-8000-000000000204",
} as const;

export const INGREDIENT = {
  cupM: "00000000-0000-4000-8000-000000000301",
  cupL: "00000000-0000-4000-8000-000000000302",
  lemonadeBase: "00000000-0000-4000-8000-000000000303",
  flavorStrawberry: "00000000-0000-4000-8000-000000000304",
  nata: "00000000-0000-4000-8000-000000000305",
  jelly: "00000000-0000-4000-8000-000000000306",
} as const;

export const ADDON = {
  nata: "00000000-0000-4000-8000-000000000401",
  jelly: "00000000-0000-4000-8000-000000000402",
} as const;

export const stockCatalog: StockCatalog = {
  recipes: {
    [VARIANT.strawberryM]: [
      { ingredientId: INGREDIENT.cupM, qty: 1 },
      { ingredientId: INGREDIENT.lemonadeBase, qty: 180 },
      { ingredientId: INGREDIENT.flavorStrawberry, qty: 30 },
    ],
    [VARIANT.strawberryL]: [
      { ingredientId: INGREDIENT.cupL, qty: 1 },
      { ingredientId: INGREDIENT.lemonadeBase, qty: 250 },
      { ingredientId: INGREDIENT.flavorStrawberry, qty: 40 },
    ],
    [VARIANT.classicM]: [
      { ingredientId: INGREDIENT.cupM, qty: 1 },
      { ingredientId: INGREDIENT.lemonadeBase, qty: 180 },
    ],
    [VARIANT.classicL]: [
      { ingredientId: INGREDIENT.cupL, qty: 1 },
      { ingredientId: INGREDIENT.lemonadeBase, qty: 250 },
    ],
  },
  addons: {
    [ADDON.nata]: { ingredientId: INGREDIENT.nata, qtyPerAddon: 1 },
    [ADDON.jelly]: { ingredientId: INGREDIENT.jelly, qtyPerAddon: 1 },
  },
};

/** API-2 full response built from the fixture above (Phase 5 route must return this shape). */
export const apiCatalog = {
  version: 1,
  changed: true as const,
  catalog: {
    series: [{ id: SERIES_ID, name: "Lemon Soda", slug: "lemon-soda", sortOrder: 1 }],
    products: [
      {
        id: PRODUCT.strawberry,
        seriesId: SERIES_ID,
        name: "Lemon Soda Strawberry",
        sortOrder: 1,
        variants: [
          { id: VARIANT.strawberryM, size: "M" as const, priceCentavos: 4900 },
          { id: VARIANT.strawberryL, size: "L" as const, priceCentavos: 5900 },
        ],
      },
      {
        id: PRODUCT.classic,
        seriesId: SERIES_ID,
        name: "Classic Sugar-Free Lemonade",
        sortOrder: 2,
        variants: [
          { id: VARIANT.classicM, size: "M" as const, priceCentavos: 3900 },
          { id: VARIANT.classicL, size: "L" as const, priceCentavos: 4900 },
        ],
      },
    ],
    ingredients: [
      { id: INGREDIENT.cupM, name: "Cup Medium", unit: "pc" },
      { id: INGREDIENT.cupL, name: "Cup Large", unit: "pc" },
      { id: INGREDIENT.lemonadeBase, name: "Lemonade Base", unit: "ml" },
      { id: INGREDIENT.flavorStrawberry, name: "Strawberry Flavor", unit: "ml" },
      { id: INGREDIENT.nata, name: "Nata de Coco", unit: "serving" },
      { id: INGREDIENT.jelly, name: "Fruit Jelly", unit: "serving" },
    ],
    recipes: Object.entries(stockCatalog.recipes).flatMap(([variantId, rows]) =>
      rows.map((r) => ({ variantId, ingredientId: r.ingredientId, qty: r.qty })),
    ),
    addons: [
      {
        id: ADDON.nata,
        name: "Nata de Coco",
        priceCentavos: 1000,
        ingredientId: INGREDIENT.nata,
        qtyPerAddon: 1,
        sortOrder: 1,
      },
      {
        id: ADDON.jelly,
        name: "Fruit Jelly",
        priceCentavos: 1000,
        ingredientId: INGREDIENT.jelly,
        qtyPerAddon: 1,
        sortOrder: 2,
      },
    ],
  },
  stock: {
    [INGREDIENT.cupM]: 100,
    [INGREDIENT.cupL]: 100,
    [INGREDIENT.lemonadeBase]: 10000,
    [INGREDIENT.flavorStrawberry]: 1000,
    [INGREDIENT.nata]: 10,
    [INGREDIENT.jelly]: 10,
  } as Record<string, number>,
  settings: { gcashQr: null as string | null, shopName: "Lelelemon Test" },
};
