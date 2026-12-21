import { z } from "zod";
import { db } from "@/lib/db";
import { MAX_CENTAVOS } from "@/lib/money";
import { getStockLevels, type StockLevels } from "@/lib/stock";
import { bumpCatalogVersion, slugify } from "./catalog-edit";
import { qrDataUrl } from "./qr-url";

// Admin Products (name, series, sizes, prices, recipes). Recipes are the same rows API-1 uses to
// deduct stock and API-2 sends for kiosk availability, so an edit here is what the kiosk sells.

export const SIZES = ["M", "L"] as const;
export const MAX_RECIPE_QTY = 100_000;

const threeDecimals = (n: number) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6;
const unique = <T>(rows: T[], key: (r: T) => string) => new Set(rows.map(key)).size === rows.length;

const recipeLine = z.object({
  ingredientId: z.uuid("Pick an ingredient."),
  qty: z
    .number("Enter a quantity.")
    .positive("Use more than 0.")
    .max(MAX_RECIPE_QTY, `Enter at most ${MAX_RECIPE_QTY.toLocaleString()}.`)
    .refine(threeDecimals, "Use at most 3 decimal places."),
});

const sizeInput = z.object({
  size: z.enum(SIZES, "Pick a size."),
  priceCentavos: z
    .number("Enter a price.")
    .int("Use whole centavos.")
    .min(0, "Price cannot be negative.")
    .max(MAX_CENTAVOS, "Price is too high."),
  // An empty recipe would never run out on the kiosk and deduct nothing: require one line.
  recipe: z
    .array(recipeLine)
    .min(1, "Add at least one ingredient.")
    .max(30, "Use at most 30 ingredients.")
    .refine((r) => unique(r, (l) => l.ingredientId), "Use each ingredient once per size."),
});

export const productInputSchema = z.object({
  name: z
    .string("Enter a name.")
    .trim()
    .min(1, "Enter a name.")
    .max(120, "Use at most 120 characters."),
  seriesId: z.uuid("Pick a series."),
  isActive: z.boolean().default(true),
  sizes: z
    .array(sizeInput)
    .min(1, "Sell at least one size.")
    .max(SIZES.length)
    .refine((s) => unique(s, (x) => x.size), "Each size once."),
});
export type ProductInput = z.infer<typeof productInputSchema>;

type RecipeRow = { ingredientId: string; qty: number };

/** Drinks the current stock can make: the scarcest ingredient decides; no recipe means 0. */
export function servingsLeft(recipe: RecipeRow[], stock: StockLevels): number {
  if (recipe.length === 0) return 0;
  return Math.max(
    0,
    Math.min(...recipe.map((r) => Math.floor((stock[r.ingredientId] ?? 0) / r.qty))),
  );
}

/** Products page data: every product (hidden ones too), active sizes with recipes and servings left. */
export async function getProducts() {
  const [series, ingredients, products, stock] = await Promise.all([
    db.series.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true },
    }),
    db.ingredient.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, unit: true },
    }),
    db.product.findMany({
      orderBy: [{ series: { sortOrder: "asc" } }, { sortOrder: "asc" }],
      include: {
        series: { select: { name: true } },
        variants: {
          orderBy: { size: "desc" }, // M before L
          include: {
            recipes: {
              include: { ingredient: { select: { name: true, unit: true, sortOrder: true } } },
            },
            _count: { select: { orderItems: true } },
          },
        },
      },
    }),
    getStockLevels(db),
  ]);
  return {
    series,
    ingredients,
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      seriesId: p.seriesId,
      series: p.series.name,
      isActive: p.isActive,
      image: qrDataUrl(p.image, p.imageMime),
      hasOrders: p.variants.some((v) => v._count.orderItems > 0),
      sizes: p.variants
        .filter((v) => v.isActive)
        .map((v) => {
          const recipe = v.recipes
            .sort((a, b) => a.ingredient.sortOrder - b.ingredient.sortOrder)
            .map((r) => ({
              ingredientId: r.ingredientId,
              name: r.ingredient.name,
              unit: r.ingredient.unit,
              qty: r.qty.toNumber(),
            }));
          return {
            size: v.size as (typeof SIZES)[number],
            priceCentavos: v.priceCentavos,
            servingsLeft: servingsLeft(recipe, stock),
            recipe,
          };
        }),
    })),
  };
}

/** Why the input can't be saved (unknown series or ingredient, name taken), or null. */
export async function checkProduct(input: ProductInput, exceptId?: string): Promise<string | null> {
  const ids = [...new Set(input.sizes.flatMap((s) => s.recipe.map((r) => r.ingredientId)))];
  const [series, found, clash] = await Promise.all([
    db.series.count({ where: { id: input.seriesId, isActive: true } }),
    db.ingredient.count({ where: { id: { in: ids } } }),
    db.product.findFirst({
      where: {
        OR: [
          { name: { equals: input.name, mode: "insensitive" } },
          ...(exceptId ? [] : [{ slug: slugify(input.name) }]),
        ],
        ...(exceptId && { id: { not: exceptId } }),
      },
      select: { id: true },
    }),
  ]);
  if (series === 0) return "Pick a series.";
  if (found !== ids.length) return "A recipe ingredient no longer exists. Reload and try again.";
  if (clash) return `A product named “${input.name}” already exists.`;
  return null;
}

/**
 * Creates or updates a product with its sizes and recipes in one transaction, then bumps the
 * catalog version. A size left out is deactivated, never deleted: past order items reference it.
 * The slug (seed natural key) is set once on create.
 */
export async function saveProduct(input: ProductInput, id?: string): Promise<string> {
  const { name, seriesId, isActive } = input;
  return db.$transaction(
    async (tx) => {
      let productId = id;
      if (productId) {
        await tx.product.update({ where: { id: productId }, data: { name, seriesId, isActive } });
      } else {
        const last = await tx.product.aggregate({ where: { seriesId }, _max: { sortOrder: true } });
        const created = await tx.product.create({
          data: {
            name,
            seriesId,
            isActive,
            slug: slugify(name),
            sortOrder: (last._max.sortOrder ?? 0) + 1,
          },
        });
        productId = created.id;
      }
      const existing = await tx.productVariant.findMany({ where: { productId } });
      for (const size of SIZES) {
        const want = input.sizes.find((s) => s.size === size);
        const have = existing.find((v) => v.size === size);
        if (!want) {
          if (have?.isActive)
            await tx.productVariant.update({ where: { id: have.id }, data: { isActive: false } });
          continue;
        }
        const data = { priceCentavos: want.priceCentavos, isActive: true };
        const variantId = have
          ? (await tx.productVariant.update({ where: { id: have.id }, data })).id
          : (await tx.productVariant.create({ data: { ...data, productId, size } })).id;
        await tx.recipe.deleteMany({ where: { variantId } });
        await tx.recipe.createMany({
          data: want.recipe.map((r) => ({ variantId, ingredientId: r.ingredientId, qty: r.qty })),
        });
      }
      await bumpCatalogVersion(tx);
      return productId;
    },
    { timeout: 15_000 }, // ~10 sequential round trips to Neon
  );
}

/**
 * Delete: a product with past orders is archived (hidden from the kiosk, Prices and new sales;
 * order history keeps its snapshots). One never sold is removed with its sizes and recipes.
 */
export async function deleteProduct(id: string): Promise<{ archived: boolean }> {
  return db.$transaction(async (tx) => {
    const sold = await tx.orderItem.count({ where: { variant: { productId: id } } });
    if (sold > 0) await tx.product.update({ where: { id }, data: { isActive: false } });
    else await tx.product.delete({ where: { id } });
    await bumpCatalogVersion(tx);
    return { archived: sold > 0 };
  });
}
