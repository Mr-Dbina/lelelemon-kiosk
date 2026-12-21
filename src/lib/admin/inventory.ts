import { z } from "zod";
import { db } from "@/lib/db";
import { getStockLevels, sortRestock } from "@/lib/stock";
import { slugify } from "./catalog-edit";

// API-6 / API-7 / API-8 (US-8, US-9). Stock is the ledger sum (ADR-1); nothing stores a balance.

export type StockStatus = "full" | "low" | "out";

/** Out at or below zero (negative after offline shortfalls), low at or below the threshold. */
export function stockStatus(stock: number, threshold: number): StockStatus {
  if (stock <= 0) return "out";
  return stock <= threshold ? "low" : "full";
}

export const MAX_MOVEMENT = 1_000_000;

/** Units allowed by ck_ingredients_unit (0001). */
export const UNITS = ["pc", "ml", "bottle", "serving"] as const;

/** API-8 body (FAIL-16): stock in is positive; adjustment is any non-zero amount. Whole units only. */
export const movementInputSchema = z
  .object({
    ingredientId: z.uuid("Unknown ingredient."),
    qtyDelta: z
      .number("Enter an amount.")
      .int("Use a whole number.")
      .refine((n) => n !== 0, "Enter an amount other than 0.")
      .refine(
        (n) => Math.abs(n) <= MAX_MOVEMENT,
        `Enter at most ${MAX_MOVEMENT.toLocaleString()}.`,
      ),
    reason: z.enum(["stock_in", "adjustment"]),
    note: z
      .string()
      .trim()
      .max(500, "Keep the note under 500 characters.")
      .optional()
      .transform((s) => s || null),
  })
  .refine((b) => b.reason !== "stock_in" || b.qtyDelta > 0, {
    path: ["qtyDelta"],
    message: "Stock in must be more than 0.",
  });

const wholeAmount = (what: string) =>
  z
    .number(`Enter ${what}.`)
    .int("Use a whole number.")
    .min(0, "Cannot be negative.")
    .max(MAX_MOVEMENT, `Enter at most ${MAX_MOVEMENT.toLocaleString()}.`);

/** Ingredient edit body: name, unit and low-stock threshold. */
export const ingredientInputSchema = z.object({
  name: z
    .string("Enter a name.")
    .trim()
    .min(1, "Enter a name.")
    .max(120, "Use at most 120 characters."),
  unit: z.enum(UNITS, "Pick a unit."),
  lowThreshold: wholeAmount("a threshold"),
});

/** Ingredient create body: as edit, plus optional opening stock (written as one stock_in movement). */
export const ingredientCreateSchema = ingredientInputSchema.extend({
  initialStock: wholeAmount("an amount").default(0),
});

/** Name taken (any case) by another ingredient, or its slug is. */
export async function ingredientNameTaken(name: string, exceptId?: string) {
  const clash = await db.ingredient.findFirst({
    where: {
      OR: [
        { name: { equals: name, mode: "insensitive" } },
        ...(exceptId ? [] : [{ slug: slugify(name) }]),
      ],
      ...(exceptId && { id: { not: exceptId } }),
    },
    select: { id: true },
  });
  return clash !== null;
}

export type InventoryRow = {
  id: string;
  name: string;
  unit: string;
  stock: number;
  threshold: number;
  status: StockStatus;
};

export async function getInventory(): Promise<InventoryRow[]> {
  const [ingredients, levels] = await Promise.all([
    db.ingredient.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    getStockLevels(db),
  ]);
  return ingredients.map((i) => {
    const stock = levels[i.id] ?? 0;
    const threshold = i.lowThreshold.toNumber();
    return {
      id: i.id,
      name: i.name,
      unit: i.unit,
      stock,
      threshold,
      status: stockStatus(stock, threshold),
    };
  });
}

/** Q-4: ingredient use by PAID sales in the last 7 days (voided sales excluded). */
async function used7d(): Promise<Record<string, number>> {
  const rows = await db.$queryRaw<{ id: string; used: number }[]>`
    SELECT m.ingredient_id AS id, (-SUM(m.qty_delta))::float8 AS used
    FROM stock_movements m JOIN orders o ON o.id = m.order_id
    WHERE m.reason = 'sale' AND o.status = 'PAID' AND o.created_at_client >= now() - interval '7 days'
    GROUP BY m.ingredient_id`;
  return Object.fromEntries(rows.map((r) => [r.id, r.used]));
}

/** API-6: out of stock first, then fewest days remaining, ingredients with no sales last. */
export async function getRestock() {
  const [inventory, used] = await Promise.all([getInventory(), used7d()]);
  const byId = new Map(inventory.map((i) => [i.id, i]));
  return sortRestock(
    inventory.map((i) => ({ ingredientId: i.id, stock: i.stock, used7d: used[i.id] ?? 0 })),
  ).map(({ ingredientId, stock, used7d: used, daysRemaining }) => {
    const i = byId.get(ingredientId)!;
    return {
      ingredientId,
      name: i.name,
      unit: i.unit,
      stock,
      threshold: i.threshold,
      avgDailyUse: Math.round((used / 7) * 1000) / 1000,
      daysRemaining:
        daysRemaining === null ? null : Math.max(0, Math.round(daysRemaining * 10) / 10),
      status: i.status,
    };
  });
}
