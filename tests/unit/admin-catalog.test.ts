import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { slugify } from "@/lib/admin/catalog-edit";
import { formatMdy, monthGrid } from "@/lib/admin/dates";
import { ingredientCreateSchema, ingredientInputSchema } from "@/lib/admin/inventory";
import { productInputSchema, servingsLeft } from "@/lib/admin/products";
import { parseDecimal, parseWhole, sanitizeNumber } from "@/lib/numeric";

describe("sanitizeNumber (numbers-only inputs)", () => {
  it("drops letters, spaces, e, + and - from whole-number fields", () => {
    expect(sanitizeNumber("1e3")).toBe("13");
    expect(sanitizeNumber(" 1 000 ")).toBe("1000");
    expect(sanitizeNumber("+5")).toBe("5");
    expect(sanitizeNumber("-5")).toBe("5");
    expect(sanitizeNumber("12.5")).toBe("12"); // pasted fraction is cut, not merged
    expect(sanitizeNumber("abc")).toBe("");
  });
  it("keeps one decimal point and caps the places", () => {
    expect(sanitizeNumber("49.999", { decimals: 2 })).toBe("49.99");
    expect(sanitizeNumber("1.2.3", { decimals: 3 })).toBe("1.23");
    expect(sanitizeNumber("₱ 65.5", { decimals: 2 })).toBe("65.5");
    expect(sanitizeNumber("7.", { decimals: 2 })).toBe("7.");
  });
  it("keeps only a leading minus on signed fields", () => {
    expect(sanitizeNumber("-250", { negative: true })).toBe("-250");
    expect(sanitizeNumber("2-50", { negative: true })).toBe("250");
    expect(sanitizeNumber("--5", { negative: true })).toBe("-5");
  });
  it("parses whole and decimal text strictly", () => {
    expect(parseWhole("-12")).toBe(-12);
    expect(parseWhole("1.5")).toBeNull();
    expect(parseWhole("-")).toBeNull();
    expect(parseWhole("")).toBeNull();
    expect(parseDecimal("0.125")).toBe(0.125);
    expect(parseDecimal("0.1255")).toBeNull();
    expect(parseDecimal(".5")).toBeNull();
  });
});

describe("ingredient schemas", () => {
  const ok = { name: " Mango Base ", unit: "ml", lowThreshold: 500 };
  it("trims the name and accepts the DB units", () => {
    const r = ingredientInputSchema.safeParse(ok);
    expect(r.success && r.data.name).toBe("Mango Base");
    expect(ingredientInputSchema.safeParse({ ...ok, unit: "kg" }).success).toBe(false);
  });
  it("needs whole, non-negative thresholds and opening stock", () => {
    for (const lowThreshold of [-1, 1.5, Number.NaN, "10"])
      expect(ingredientInputSchema.safeParse({ ...ok, lowThreshold }).success).toBe(false);
    expect(ingredientCreateSchema.parse(ok).initialStock).toBe(0);
    expect(ingredientCreateSchema.safeParse({ ...ok, initialStock: 2.5 }).success).toBe(false);
    expect(ingredientCreateSchema.safeParse({ ...ok, initialStock: -1 }).success).toBe(false);
  });
  it("refuses an empty name", () => {
    expect(ingredientInputSchema.safeParse({ ...ok, name: "  " }).success).toBe(false);
  });
});

describe("productInputSchema", () => {
  const ing = randomUUID();
  const size = { size: "M", priceCentavos: 4900, recipe: [{ ingredientId: ing, qty: 30 }] };
  const ok = { name: "Mango Lemon", seriesId: randomUUID(), sizes: [size] };
  it("accepts a product with one size and defaults to active", () => {
    const r = productInputSchema.safeParse(ok);
    expect(r.success && r.data.isActive).toBe(true);
  });
  it("needs a size, a recipe line per size, and unique sizes and ingredients", () => {
    expect(productInputSchema.safeParse({ ...ok, sizes: [] }).success).toBe(false);
    expect(productInputSchema.safeParse({ ...ok, sizes: [{ ...size, recipe: [] }] }).success).toBe(
      false,
    );
    expect(productInputSchema.safeParse({ ...ok, sizes: [size, size] }).success).toBe(false);
    const twice = { ...size, recipe: [size.recipe[0], size.recipe[0]] };
    expect(productInputSchema.safeParse({ ...ok, sizes: [twice] }).success).toBe(false);
  });
  it("checks prices and quantities", () => {
    const bad = (patch: object) =>
      productInputSchema.safeParse({ ...ok, sizes: [{ ...size, ...patch }] }).success;
    expect(bad({ priceCentavos: 49.5 })).toBe(false);
    expect(bad({ priceCentavos: -1 })).toBe(false);
    expect(bad({ size: "S" })).toBe(false);
    expect(bad({ recipe: [{ ingredientId: ing, qty: 0 }] })).toBe(false);
    expect(bad({ recipe: [{ ingredientId: ing, qty: 0.1255 }] })).toBe(false);
    expect(bad({ recipe: [{ ingredientId: ing, qty: 0.125 }] })).toBe(true);
  });
});

describe("servingsLeft", () => {
  it("is limited by the scarcest ingredient and never negative", () => {
    const recipe = [
      { ingredientId: "a", qty: 30 },
      { ingredientId: "b", qty: 1 },
    ];
    expect(servingsLeft(recipe, { a: 95, b: 10 })).toBe(3);
    expect(servingsLeft(recipe, { a: -5, b: 10 })).toBe(0);
    expect(servingsLeft(recipe, {})).toBe(0);
    expect(servingsLeft([], { a: 1 })).toBe(0);
  });
});

describe("slugify", () => {
  it("makes URL-safe slugs within 80 chars", () => {
    expect(slugify("Honey Lemon!")).toBe("honey-lemon");
    expect(slugify("Crème Brûlée")).toBe("creme-brulee");
    expect(slugify("!!!")).toBe("item");
    expect(slugify("a".repeat(100)).length).toBe(80);
  });
});

describe("DatePicker helpers", () => {
  it("formats MM/DD/YYYY and builds a Sunday-first 6-week grid", () => {
    expect(formatMdy("2026-12-21")).toBe("12/21/2026");
    const grid = monthGrid("2026-12-01"); // Dec 1 2026 is a Tuesday
    expect(grid).toHaveLength(42);
    expect(grid[0]).toBe("2026-11-29");
    expect(grid[2]).toBe("2026-12-01");
  });
});
