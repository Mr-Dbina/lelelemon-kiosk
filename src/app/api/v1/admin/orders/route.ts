import type { NextRequest } from "next/server";
import { z } from "zod";
import { invalid, ok } from "@/lib/api/responses";
import { requireAdminApi } from "@/lib/auth";
import { addDays, manilaStart } from "@/lib/admin/dates";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  date: z.iso.date("Use a date like 2026-12-20.").optional(),
  status: z.enum(["PAID", "VOIDED"]).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

// API-13: orders newest first. `date` is a Manila calendar day of the kiosk sale time. Rows show the
// stored snapshots only (FAIL-6), never live catalog prices.
export async function GET(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const params = Object.fromEntries([...req.nextUrl.searchParams].filter(([, v]) => v !== ""));
  const query = querySchema.safeParse(params);
  if (!query.success) return invalid(query.error, "Check the filters.");
  const { date, status, page, limit } = query.data;

  const where = {
    ...(status && { status }),
    ...(date && { createdAtClient: { gte: manilaStart(date), lt: manilaStart(addDays(date, 1)) } }),
  };
  const [rows, total] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: [{ createdAtClient: "desc" }, { orderNo: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      include: { items: { orderBy: { createdAt: "asc" }, include: { addons: true } } },
    }),
    db.order.count({ where }),
  ]);
  return ok({
    orders: rows.map((o) => ({
      id: o.id,
      orderNo: Number(o.orderNo),
      status: o.status,
      paymentMethod: o.paymentMethod,
      totalCentavos: o.totalCentavos,
      cashReceivedCentavos: o.cashReceivedCentavos,
      changeCentavos: o.changeCentavos,
      createdAtClient: o.createdAtClient.toISOString(),
      syncedAt: o.syncedAt.toISOString(),
      voidedAt: o.voidedAt?.toISOString() ?? null,
      voidReason: o.voidReason,
      items: o.items.map((i) => ({
        id: i.id,
        productName: i.productName,
        size: i.size,
        qty: i.qty,
        unitPriceCentavos: i.unitPriceCentavos,
        addons: i.addons.map((a) => ({ name: a.addonName, priceCentavos: a.priceCentavos })),
      })),
    })),
    page,
    limit,
    total,
  });
}
