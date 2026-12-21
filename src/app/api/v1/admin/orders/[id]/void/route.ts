import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, invalid, ok } from "@/lib/api/responses";
import { requireAdminApi } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  reason: z
    .string("Enter a reason.")
    .trim()
    .min(1, "Enter a reason.")
    .max(500, "Keep the reason under 500 characters."),
});

// API-14 (US-12, FAIL-7): one transaction. The guarded UPDATE lets exactly one void through; it then
// writes the exact negation of the sale movements. uq_movements_order_ingredient_reason is the backstop.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return fail(404, "NOT_FOUND", "Order not found.");
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return invalid(body.error);
  const { reason } = body.data;

  const reversed = await db.$transaction(async (tx) => {
    const updated = await tx.$queryRaw<{ id: string }[]>`
      UPDATE orders SET status = 'VOIDED', voided_at = now(), void_reason = ${reason}, updated_at = now()
      WHERE id = ${id}::uuid AND status = 'PAID' RETURNING id`;
    if (!updated.length) return null;
    const sales = await tx.stockMovement.findMany({ where: { orderId: id, reason: "sale" } });
    await tx.stockMovement.createMany({
      data: sales.map((m) => ({
        ingredientId: m.ingredientId,
        qtyDelta: m.qtyDelta.negated(),
        reason: "void",
        orderId: id,
        userId: user.id,
      })),
    });
    return sales.length;
  });

  if (reversed === null) {
    const exists = await db.order.findUnique({ where: { id }, select: { id: true } });
    return exists
      ? fail(409, "ALREADY_VOIDED", "This order is already voided.")
      : fail(404, "NOT_FOUND", "Order not found.");
  }
  return ok({ id, status: "VOIDED", movementsReversed: reversed });
}
