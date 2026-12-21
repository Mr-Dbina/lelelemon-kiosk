import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { addDays, fillDays, manilaStart, toManilaDate } from "./dates";
import { getRestock } from "./inventory";

// API-5 (US-7, FAIL-9, FAIL-12). Every sales figure goes through paidInRange: PAID only, grouped by
// the kiosk sale time (created_at_client) on the Asia/Manila calendar.

export const RANGES = { "7d": 7, "30d": 30 } as const;
export type Range = keyof typeof RANGES;

/** The one sales filter (FAIL-9): PAID orders whose kiosk sale time is in [from, to). */
const paidInRange = (from: Date, to: Date) =>
  Prisma.sql`o.status = 'PAID' AND o.created_at_client >= ${from} AND o.created_at_client < ${to}`;

export async function getDashboard(range: Range, now = new Date()) {
  const today = toManilaDate(now);
  const days = RANGES[range];
  const from = manilaStart(addDays(today, 1 - days));
  const to = manilaStart(addDays(today, 1));

  const [daily, top, [last], restock] = await Promise.all([
    db.$queryRaw<{ date: string; total: bigint; orders: bigint }[]>`
      SELECT (o.created_at_client AT TIME ZONE 'Asia/Manila')::date::text AS date,
             SUM(o.total_centavos)::int8 AS total, COUNT(*)::int8 AS orders
      FROM orders o WHERE ${paidInRange(from, to)} GROUP BY 1`,
    db.$queryRaw<{ name: string; size: string; qty: bigint }[]>`
      SELECT oi.product_name AS name, oi.size, SUM(oi.qty)::int8 AS qty
      FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE ${paidInRange(from, to)}
      GROUP BY oi.product_name, oi.size ORDER BY qty DESC, name, oi.size LIMIT 5`,
    db.$queryRaw<{ at: Date | null }[]>`SELECT max(synced_at) AS at FROM orders`,
    getRestock(),
  ]);

  const series = fillDays(
    today,
    days,
    daily.map((r) => ({ date: r.date, totalCentavos: Number(r.total), orders: Number(r.orders) })),
  );
  const { totalCentavos: salesTodayCentavos, orders: ordersToday } = series.at(-1)!; // fillDays always ends with today
  return {
    range,
    salesTodayCentavos,
    ordersToday,
    avgOrderCentavos: ordersToday ? Math.round(salesTodayCentavos / ordersToday) : 0,
    series,
    topDrinks: top.map((t) => ({ name: t.name, size: t.size, qty: Number(t.qty) })),
    restockTop: restock.slice(0, 5),
    lastSyncedAt: last?.at?.toISOString() ?? null,
  };
}

export type Dashboard = Awaited<ReturnType<typeof getDashboard>>;
