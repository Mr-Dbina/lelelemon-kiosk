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
