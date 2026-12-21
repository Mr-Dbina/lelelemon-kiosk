import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, invalid, ok } from "@/lib/api/responses";
import { requireAdminApi } from "@/lib/auth";
import { bumpCatalogVersion } from "@/lib/admin/catalog-edit";
import { ingredientInputSchema, ingredientNameTaken } from "@/lib/admin/inventory";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const NOT_FOUND = () => fail(404, "NOT_FOUND", "Ingredient not found.");

/** Edits name, unit and threshold. The slug (seed natural key) is kept. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NOT_FOUND();
  const body = ingredientInputSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return invalid(body.error);
  const { name, unit, lowThreshold } = body.data;

  if (!(await db.ingredient.findUnique({ where: { id }, select: { id: true } })))
    return NOT_FOUND();
  if (await ingredientNameTaken(name, id))
    return fail(409, "DUPLICATE", `An ingredient named “${name}” already exists.`);
  await db.$transaction(async (tx) => {
    await tx.ingredient.update({ where: { id }, data: { name, unit, lowThreshold } });
    await bumpCatalogVersion(tx);
  });
  return ok({ id, name, unit, lowThreshold });
}

/**
 * Hard delete only for an unused ingredient. Recipes, add-ons and the stock ledger reference it
 * with ON DELETE RESTRICT, and the ledger is history, so any of those blocks the delete with a
 * message naming what uses it.
 */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NOT_FOUND();

  const ingredient = await db.ingredient.findUnique({
    where: { id },
    select: {
      name: true,
      recipes: { select: { variant: { select: { product: { select: { name: true } } } } } },
      addons: { select: { name: true } },
      _count: { select: { stockMovements: true } },
    },
  });
  if (!ingredient) return NOT_FOUND();
  const products = [...new Set(ingredient.recipes.map((r) => r.variant.product.name))].sort();
  if (products.length > 0)
    return fail(
      409,
      "IN_USE",
      `${ingredient.name} is in the recipe for ${products.join(", ")}. Remove it from those recipes first.`,
    );
  if (ingredient.addons.length > 0)
    return fail(
      409,
      "IN_USE",
      `${ingredient.name} is used by the add-on ${ingredient.addons.map((a) => a.name).join(", ")}.`,
    );
  if (ingredient._count.stockMovements > 0)
    return fail(
      409,
      "HAS_HISTORY",
      `${ingredient.name} has stock history, so it is kept for the movement log. It can't be deleted.`,
    );

  await db.$transaction(async (tx) => {
    await tx.ingredient.delete({ where: { id } });
    await bumpCatalogVersion(tx);
  });
  return ok({ id, deleted: true });
}
