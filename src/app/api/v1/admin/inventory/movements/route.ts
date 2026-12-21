import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, invalid, ok } from "@/lib/api/responses";
import { requireAdminApi } from "@/lib/auth";
import { movementInputSchema } from "@/lib/admin/inventory";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

const querySchema = z.object({
  reason: z.enum(["sale", "stock_in", "adjustment", "void"]).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});

// API-9: movement log, newest first, with ingredient, order number and author.
export async function GET(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const params = Object.fromEntries([...req.nextUrl.searchParams].filter(([, v]) => v !== ""));
  const query = querySchema.safeParse(params);
  if (!query.success) return invalid(query.error, "Check the filters.");
  const { reason, page } = query.data;
  const where = reason ? { reason } : {};

  const [rows, total] = await Promise.all([
    db.stockMovement.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        ingredient: { select: { name: true, unit: true } },
        order: { select: { orderNo: true } },
        user: { select: { username: true } },
      },
    }),
    db.stockMovement.count({ where }),
  ]);
  return ok({
    movements: rows.map((m) => ({
      id: m.id,
      createdAt: m.createdAt.toISOString(),
      ingredientId: m.ingredientId,
      ingredient: m.ingredient.name,
      unit: m.ingredient.unit,
      qtyDelta: m.qtyDelta.toNumber(),
      reason: m.reason,
      note: m.note,
      orderNo: m.order ? Number(m.order.orderNo) : null,
      user: m.user?.username ?? null,
    })),
    page,
    limit: PAGE_SIZE,
    total,
  });
}

// API-8: stock in / adjustment. One ledger row authored by the session user (FR-14); the new balance
// is the ledger sum, so nothing else is written (ADR-1). No catalog version bump: API-2 always sends stock.
export async function POST(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const body = movementInputSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return invalid(body.error);
  const { ingredientId, qtyDelta, reason, note } = body.data;

  const ingredient = await db.ingredient.findUnique({
    where: { id: ingredientId },
    select: { id: true },
  });
  if (!ingredient) return fail(404, "NOT_FOUND", "Ingredient not found.");

  const movement = await db.stockMovement.create({
    data: { ingredientId, qtyDelta, reason, note, userId: user.id },
  });
  const { _sum } = await db.stockMovement.aggregate({
    where: { ingredientId },
    _sum: { qtyDelta: true },
  });
  return ok(
    {
      movement: {
        id: movement.id,
        ingredientId,
        qtyDelta: movement.qtyDelta.toNumber(),
        reason,
        note,
        createdAt: movement.createdAt.toISOString(),
      },
      stock: _sum.qtyDelta?.toNumber() ?? 0,
    },
    201,
  );
}
