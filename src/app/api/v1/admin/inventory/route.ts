import type { NextRequest } from "next/server";
import { fail, invalid, ok } from "@/lib/api/responses";
import { requireAdminApi } from "@/lib/auth";
import { bumpCatalogVersion, slugify } from "@/lib/admin/catalog-edit";
import { getInventory, ingredientCreateSchema, ingredientNameTaken } from "@/lib/admin/inventory";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

// API-7: ingredients with stock (ledger sum), unit, threshold and status.
export async function GET(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  return ok(await getInventory());
}

/** Adds an ingredient; opening stock is one authored stock_in movement so the ledger stays the truth. */
export async function POST(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const body = ingredientCreateSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return invalid(body.error);
  const { name, unit, lowThreshold, initialStock } = body.data;
  if (await ingredientNameTaken(name))
    return fail(409, "DUPLICATE", `An ingredient named “${name}” already exists.`);

  const last = await db.ingredient.aggregate({ _max: { sortOrder: true } });
  const ingredient = await db.$transaction(async (tx) => {
    const created = await tx.ingredient.create({
      data: {
        name,
        slug: slugify(name),
        unit,
        lowThreshold,
        sortOrder: (last._max.sortOrder ?? 0) + 1,
      },
    });
    if (initialStock > 0)
      await tx.stockMovement.create({
        data: {
          ingredientId: created.id,
          qtyDelta: initialStock,
          reason: "stock_in",
          note: "Opening stock",
          userId: user.id,
        },
      });
    await bumpCatalogVersion(tx);
    return created;
  });
  return ok({ id: ingredient.id, name, unit, lowThreshold, stock: initialStock }, 201);
}
