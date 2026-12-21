"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Toast } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { rowClass, Table, Td, Th } from "@/components/ui/table";
import { toManilaDate } from "@/lib/admin/dates";
import { formatPhp } from "@/lib/money";
import { ApiError, sendJson, useApi } from "./api";
import { formatDateTime, formatTime } from "./format";
import { ErrorState, PageHeader, Pager } from "./states";

type Order = {
  id: string;
  orderNo: number;
  status: "PAID" | "VOIDED";
  paymentMethod: "CASH" | "GCASH";
  totalCentavos: number;
  cashReceivedCentavos: number | null;
  changeCentavos: number | null;
  createdAtClient: string;
  syncedAt: string;
  voidedAt: string | null;
  voidReason: string | null;
  items: {
    id: string;
    productName: string;
    size: string;
    qty: number;
    unitPriceCentavos: number;
    addons: { name: string; priceCentavos: number }[];
  }[];
};
type Data = { orders: Order[]; page: number; limit: number; total: number };

const METHOD = { CASH: "Cash", GCASH: "GCash" };
// Phones: the View column stays pinned at the right edge so it is reachable without side-scrolling.
const PIN = "max-sm:sticky max-sm:right-0 max-sm:border-l max-sm:border-line";
const sizeName = (s: string) => (s === "M" ? "Medium" : "Large");
const summary = (o: Order) => o.items.map((i) => `${i.qty}× ${i.productName} ${i.size}`).join(", ");

// SCR-10 (US-12, FLOW-6): orders by Manila day, detail from stored snapshots, void with reason.
export function Orders() {
  const [date, setDate] = useState(() => toManilaDate(new Date()));
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const { data, error, reload } = useApi<Data>(
    `/api/v1/admin/orders?date=${date}&status=${status}&page=${page}`,
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const [voiding, setVoiding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const open = data?.orders.find((o) => o.id === openId) ?? null;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <>
      <PageHeader title="Orders" />
      <div className="flex flex-wrap gap-3">
        <label className="flex w-full flex-col gap-1 text-sm font-medium sm:w-48">
          Date
          <input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setPage(1);
            }}
            className={inputClass}
          />
        </label>
        <label className="flex w-full flex-col gap-1 text-sm font-medium sm:w-48">
          Status
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className={inputClass}
          >
            <option value="">All</option>
            <option value="PAID">Paid</option>
            <option value="VOIDED">Voided</option>
          </select>
        </label>
      </div>

      {error && <ErrorState message={error} onRetry={reload} />}
      {!data ? (
        !error && <Skeleton className="h-96 w-full" />
      ) : data.orders.length === 0 ? (
        <p className="text-sm text-text-2">
          No orders for this day. Orders appear after the kiosk syncs.
        </p>
      ) : (
        <>
          <Table label="Orders">
            <thead>
              <tr>
                <Th>Order #</Th>
                <Th>Time</Th>
                <Th>Items</Th>
                <Th className="text-right">Total</Th>
                <Th>Method</Th>
                <Th>Status</Th>
                <Th className={PIN}>
                  <span className="sr-only">Details</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {data.orders.map((o) => {
                const voided = o.status === "VOIDED";
                return (
                  <tr key={o.id} className={`${rowClass} ${voided ? "text-text-2" : ""}`}>
                    <Td className={`font-mono text-[13px] ${voided ? "line-through" : ""}`}>
                      #{o.orderNo}
                    </Td>
                    <Td className="whitespace-nowrap tabular-nums">
                      {formatTime(o.createdAtClient)}
                    </Td>
                    <Td
                      className={`min-w-48 max-w-80 truncate ${voided ? "line-through" : ""}`}
                      title={summary(o)}
                    >
                      {summary(o)}
                    </Td>
                    <Td
                      className={`whitespace-nowrap text-right font-semibold tabular-nums ${voided ? "line-through" : ""}`}
                    >
                      {formatPhp(o.totalCentavos)}
                    </Td>
                    <Td>{METHOD[o.paymentMethod]}</Td>
                    <Td>
                      {voided ? <Badge tone="low">Voided</Badge> : <Badge tone="high">Paid</Badge>}
                    </Td>
                    <Td className={`${PIN} max-sm:z-[1] max-sm:bg-surface`}>
                      <Button
                        className="min-h-11"
                        onClick={() => setOpenId(o.id)}
                        aria-label={`View order #${o.orderNo}`}
                      >
                        View
                      </Button>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          <Pager page={page} pages={pages} onPage={setPage} />
        </>
      )}

      <Sheet
        open={open !== null && !voiding}
        onClose={() => setOpenId(null)}
        placement="center"
        title={open ? `Order #${open.orderNo}` : ""}
      >
        {open && <OrderDetail order={open} onVoid={() => setVoiding(true)} />}
      </Sheet>
      <VoidDialog
        order={voiding ? open : null}
        onClose={() => setVoiding(false)}
        onVoided={() => {
          setVoiding(false);
          setOpenId(null);
          setToast(`Order #${open?.orderNo} voided`);
          reload();
        }}
      />
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

function OrderDetail({ order, onVoid }: { order: Order; onVoid: () => void }) {
  return (
    <div className="flex flex-col gap-4 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-text-2">Sold</dt>
        <dd className="tabular-nums">{formatDateTime(order.createdAtClient)}</dd>
        <dt className="text-text-2">Synced</dt>
        <dd className="tabular-nums">{formatDateTime(order.syncedAt)}</dd>
        <dt className="text-text-2">Payment</dt>
        <dd>{METHOD[order.paymentMethod]}</dd>
        <dt className="text-text-2">Status</dt>
        <dd>
          {order.status === "VOIDED" ? (
            <Badge tone="low">Voided</Badge>
          ) : (
            <Badge tone="high">Paid</Badge>
          )}
        </dd>
      </dl>
      <ul className="flex flex-col border-y border-line">
        {order.items.map((i) => (
          <li key={i.id} className="flex flex-col gap-1 border-b border-line py-2 last:border-0">
            <div className="flex justify-between gap-3">
              <span>
                {i.qty}× {i.productName} <span className="text-text-2">{sizeName(i.size)}</span>
              </span>
              <span className="tabular-nums">{formatPhp(i.unitPriceCentavos * i.qty)}</span>
            </div>
            {i.addons.map((a) => (
              <div key={a.name} className="flex justify-between gap-3 pl-4 text-text-2">
                <span>+ {a.name}</span>
                <span className="tabular-nums">{formatPhp(a.priceCentavos * i.qty)}</span>
              </div>
            ))}
          </li>
        ))}
      </ul>
      <dl className="grid grid-cols-[1fr_auto] gap-y-1 tabular-nums">
        <dt className="font-semibold">Total</dt>
        <dd className="text-right text-base font-bold">{formatPhp(order.totalCentavos)}</dd>
        {order.cashReceivedCentavos !== null && (
          <>
            <dt className="text-text-2">Cash received</dt>
            <dd className="text-right">{formatPhp(order.cashReceivedCentavos)}</dd>
            <dt className="text-text-2">Change</dt>
            <dd className="text-right">{formatPhp(order.changeCentavos ?? 0)}</dd>
          </>
        )}
      </dl>
      {order.status === "VOIDED" ? (
        <p className="text-text-2">
          Voided {order.voidedAt && formatDateTime(order.voidedAt)}: {order.voidReason}
        </p>
      ) : (
        <Button variant="destructive" className="min-h-11 self-start" onClick={onVoid}>
          Void order
        </Button>
      )}
    </div>
  );
}

function VoidDialog({
  order,
  onClose,
  onVoided,
}: {
  order: Order | null;
  onClose: () => void;
  onVoided: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setReason("");
    setError(undefined);
  }, [order]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!order) return;
    if (!reason.trim()) return setError("Enter a reason.");
    setPending(true);
    try {
      await sendJson(`/api/v1/admin/orders/${order.id}/void`, "POST", { reason });
      onVoided();
    } catch (err) {
      setError(err instanceof ApiError ? (err.details[0]?.message ?? err.message) : String(err));
    }
    setPending(false);
  }

  return (
    <Sheet
      open={order !== null}
      onClose={onClose}
      placement="center"
      dismissible={false}
      title="Void order"
    >
      {order && (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <p className="text-sm">
            Void order #{order.orderNo}? Stock will be returned and sales totals will exclude it.
            This cannot be undone.
          </p>
          <div className="flex flex-col gap-1">
            <label htmlFor="void-reason" className="text-sm font-medium">
              Reason
            </label>
            <textarea
              id="void-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              rows={3}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "void-reason-error" : undefined}
              className={`${inputClass} py-2`}
              autoFocus
            />
            {error && (
              <p id="void-reason-error" className="text-xs text-low">
                {error}
              </p>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button className="min-h-11" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" className="min-h-11" loading={pending}>
              Void order
            </Button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
