"use client";

import { formatDateTime } from "@/components/admin/format";
import { formatPhp } from "@/lib/money";
import type { OutboxRow } from "@/lib/sync/dexie";
import { rejectionReason } from "@/lib/sync/rejected";

/**
 * Staff review of orders API-1 rejected (FAIL-10). Read-only and offline: rows come from the Dexie
 * outbox, stay on the device and are never retried or deleted here; the owner settles them.
 */
export function RejectedOrders({ rows }: { rows: OutboxRow[] }) {
  if (rows.length === 0)
    return <p className="text-base text-text-2">No rejected orders. Sync is clear.</p>;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-base text-text-2">
        These paid orders were refused by the server and are kept on this device. They will not be
        sent again. Show this list to the owner.
      </p>
      <ul className="flex flex-col gap-3" aria-label="Rejected orders">
        {rows.map(({ id, payload, lines, localNo, rejected }) => (
          <li key={id} className="flex flex-col gap-3 rounded-2xl bg-raised p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="font-display text-[20px] font-semibold">Order #{localNo}</h3>
              <span className="text-[13px] tabular-nums text-text-2">
                {formatDateTime(payload.createdAtClient)}
              </span>
            </div>
            <p className="text-base">
              <span className="font-semibold">{rejectionReason(rejected?.code ?? "")}</span>
              {rejected?.message && <span className="text-text-2"> {rejected.message}</span>}
              <span className="block font-mono text-[13px] text-text-2">{rejected?.code}</span>
            </p>
            <ul className="flex flex-col gap-1 border-y border-line py-2 text-base">
              {lines.map((c) => (
                <li key={c.id}>
                  {c.qty}× {c.productName}{" "}
                  <span className="text-text-2">
                    {c.size === "M" ? "Medium" : "Large"}
                    {c.addons.length > 0 && ` · + ${c.addons.map((a) => a.name).join(", ")}`}
                  </span>
                </li>
              ))}
            </ul>
            <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-base tabular-nums">
              <dt className="text-text-2">Payment</dt>
              <dd className="text-right">{payload.paymentMethod === "CASH" ? "Cash" : "GCash"}</dd>
              {payload.cashReceivedCentavos !== null && (
                <>
                  <dt className="text-text-2">Cash received</dt>
                  <dd className="text-right">{formatPhp(payload.cashReceivedCentavos)}</dd>
                </>
              )}
              <dt className="font-semibold">Total</dt>
              <dd className="text-right text-[20px] font-bold">
                {formatPhp(payload.totalCentavos)}
              </dd>
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}
