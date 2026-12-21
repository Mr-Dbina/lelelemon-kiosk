"use client";

import { Minus, Plus, Trash2, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Banner } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatPhp } from "@/lib/money";
import { missingLines, variantAvailable } from "@/lib/sync/availability";
import { MAX_LINE_QTY, setLineQty } from "@/lib/sync/cart";
import type { KioskDB } from "@/lib/sync/dexie";
import { cartTotal, lineTotal } from "@/lib/sync/order";
import { Thumb } from "./thumb";
import type { KioskData } from "./use-kiosk-data";

const CONFIRM_MS = 5000;

const iconBtn =
  "inline-flex min-h-kiosk min-w-kiosk items-center justify-center rounded-xl border border-field-line bg-surface hover:bg-raised disabled:cursor-not-allowed disabled:opacity-60";

/**
 * SCR-2 as a persistent "Order Menu": lines from snapshotted prices, tap a line to raise it and edit
 * qty or remove, clear-all behind a confirm, and the Charge button. `bare` drops the heading when
 * a sheet already shows one.
 */
export function OrderPanel({
  db,
  data,
  onCharge,
  bare = false,
}: {
  db: KioskDB;
  data: KioskData;
  onCharge: () => void;
  bare?: boolean;
}) {
  const { cart, lines, catalog, stock, products, series } = data;
  const missing = new Set(missingLines(cart, catalog).map((c) => c.id));
  const [activeId, setActiveId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const headingId = useId();
  const total = cartTotal(cart);
  const count = cart.reduce((s, c) => s + c.qty, 0);
  const seriesOf = (variantId: string) =>
    products.find((p) => p.variants.some((v) => v.id === variantId))?.seriesId;

  // The confirm strip times out so a stray tap later cannot clear the order.
  useEffect(() => {
    if (!confirmClear) return;
    const t = setTimeout(() => setConfirmClear(false), CONFIRM_MS);
    return () => clearTimeout(t);
  }, [confirmClear]);

  return (
    <section aria-labelledby={headingId} className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4">
        <h2
          id={headingId}
          className={bare ? "sr-only" : "font-display text-[22px] font-semibold leading-tight"}
        >
          Order Menu
        </h2>
        {bare && <span className="text-base text-text-2">{count} items</span>}
        <button
          type="button"
          className={iconBtn}
          aria-label="Clear order"
          disabled={cart.length === 0 || confirmClear}
          onClick={() => setConfirmClear(true)}
        >
          <Trash2 aria-hidden className="size-5" strokeWidth={1.5} />
        </button>
      </div>

      {confirmClear && (
        <div
          role="alertdialog"
          aria-label="Clear order"
          className="mx-4 mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-raised p-3"
        >
          <span className="flex-1 text-base font-medium">Clear all drinks?</span>
          <Button size="kiosk" variant="ghost" onClick={() => setConfirmClear(false)}>
            Keep
          </Button>
          <Button
            size="kiosk"
            variant="destructive"
            onClick={async () => {
              await db.cart.clear();
              setConfirmClear(false);
            }}
          >
            Clear all
          </Button>
        </div>
      )}

      {missing.size > 0 && (
        <Banner tone="error" className="mx-4 mb-2">
          A drink in the cart is no longer on the menu. Remove it to continue.
        </Banner>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-2">
        {cart.length === 0 ? (
          <p className="flex h-full min-h-32 items-center justify-center p-6 text-center text-base text-text-2">
            Tap a drink to start an order
          </p>
        ) : (
          <ul className="flex flex-col gap-1 py-1">
            {cart.map((c) => {
              const active = c.id === activeId;
              const unit = lineTotal({ ...c, qty: 1 });
              const canMore =
                c.qty < MAX_LINE_QTY &&
                !missing.has(c.id) &&
                variantAvailable(
                  c.variantId,
                  c.addons.map((a) => a.id),
                  lines,
                  catalog,
                  stock,
                );
              return (
                <li
                  key={c.id}
                  className={`rounded-2xl transition-shadow duration-150 ease-out ${
                    active
                      ? "my-1 bg-surface shadow-lift ring-1 ring-field-line dark:bg-raised"
                      : ""
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={active}
                    onClick={() => setActiveId(active ? null : c.id)}
                    className="flex min-h-kiosk w-full items-start gap-3 rounded-2xl p-2 text-left"
                  >
                    <Thumb
                      seriesId={seriesOf(c.variantId)}
                      series={series}
                      className="size-12 rounded-xl"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-semibold leading-snug">
                        {c.productName}
                      </span>
                      <span className="block break-words text-[13px] text-text-2">
                        {c.size === "M" ? "Medium" : "Large"}
                        {c.addons.length > 0 && ` · + ${c.addons.map((a) => a.name).join(", ")}`}
                      </span>
                      <span className="block text-[13px] tabular-nums text-text-2">
                        {formatPhp(unit)} <span className="font-semibold text-text">x{c.qty}</span>
                      </span>
                      {missing.has(c.id) && (
                        <span className="block text-[13px] font-medium text-low">
                          No longer on the menu
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 font-bold tabular-nums">
                      {formatPhp(lineTotal(c))}
                    </span>
                  </button>
                  {active && (
                    <div className="flex items-center gap-2 px-2 pb-2">
                      <button
                        type="button"
                        className={iconBtn}
                        aria-label={`Fewer ${c.productName}`}
                        onClick={() => setLineQty(db, c.id, c.qty - 1)}
                      >
                        <Minus aria-hidden className="size-5" strokeWidth={1.5} />
                      </button>
                      <span
                        className="min-w-8 text-center text-[20px] font-bold tabular-nums"
                        aria-label="Quantity"
                      >
                        {c.qty}
                      </span>
                      <button
                        type="button"
                        className={iconBtn}
                        aria-label={`More ${c.productName}`}
                        disabled={!canMore}
                        onClick={() => setLineQty(db, c.id, c.qty + 1)}
                      >
                        <Plus aria-hidden className="size-5" strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        className={`${iconBtn} ml-auto`}
                        aria-label={`Remove ${c.productName}`}
                        onClick={() => db.cart.delete(c.id)}
                      >
                        <X aria-hidden className="size-5" strokeWidth={1.5} />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-line p-4">
        <dl className="grid grid-cols-[1fr_auto] items-baseline gap-y-1 text-base">
          <dt className="text-text-2">
            Subtotal · {count} {count === 1 ? "item" : "items"}
          </dt>
          <dd className="text-right tabular-nums text-text-2">{formatPhp(total)}</dd>
          <dt className="font-semibold">Total</dt>
          <dd className="text-right text-[24px] font-bold tabular-nums" data-testid="cart-total">
            {formatPhp(total)}
          </dd>
        </dl>
        <button
          type="button"
          disabled={cart.length === 0 || missing.size > 0}
          onClick={onCharge}
          className="min-h-16 rounded-2xl bg-charge px-6 text-[20px] font-semibold tabular-nums text-on-charge transition-colors duration-150 ease-out hover:bg-charge-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          Charge {formatPhp(total)}
        </button>
      </div>
    </section>
  );
}
