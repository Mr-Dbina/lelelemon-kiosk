"use client";

import { Minus, Plus, Trash2 } from "lucide-react";
import { useEffect } from "react";
import { Banner } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatPhp } from "@/lib/money";
import { missingLines, variantAvailable } from "@/lib/sync/availability";
import { MAX_LINE_QTY, setLineQty } from "@/lib/sync/cart";
import type { KioskDB } from "@/lib/sync/dexie";
import { cartTotal, lineTotal } from "@/lib/sync/order";
import type { KioskData } from "./use-kiosk-data";

const iconBtn =
  "inline-flex min-h-kiosk min-w-kiosk items-center justify-center rounded border border-field-line bg-surface hover:bg-raised disabled:cursor-not-allowed disabled:opacity-60";

/** SCR-2: lines with qty -/+, remove, total from snapshotted prices, payment choice. */
export function CartScreen({
  db,
  data,
  onBack,
  onPay,
}: {
  db: KioskDB;
  data: KioskData;
  onBack: () => void;
  onPay: (method: "cash" | "gcash") => void;
}) {
  const { cart, lines, catalog, stock } = data;
  const missing = new Set(missingLines(cart, catalog).map((c) => c.id));

  useEffect(() => {
    if (cart.length === 0) onBack();
  }, [cart.length, onBack]);

  return (
    <>
      <div className="flex-1 overflow-y-auto p-4">
        <h2 className="mb-4 font-display text-[22px] font-semibold">Cart</h2>
        {missing.size > 0 && (
          <Banner tone="error" className="mb-4">
            A drink in the cart is no longer on the menu. Remove it to continue.
          </Banner>
        )}
        <ul className="flex flex-col divide-y divide-line rounded border border-line bg-surface">
          {cart.map((c) => {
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
              <li key={c.id} className="flex flex-wrap items-center gap-4 p-4">
                <div className="min-w-48 flex-1">
                  <p className="text-base font-semibold" title={c.productName}>
                    {c.productName} · {c.size}
                  </p>
                  {c.addons.length > 0 && (
                    <p className="text-[13px] text-text-2">
                      + {c.addons.map((a) => a.name).join(", ")}
                    </p>
                  )}
                  {missing.has(c.id) && (
                    <p className="text-[13px] font-medium text-low">No longer on the menu</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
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
                </div>
                <span className="w-28 text-right text-[20px] font-bold tabular-nums">
                  {formatPhp(lineTotal(c))}
                </span>
                <button
                  type="button"
                  className={iconBtn}
                  aria-label={`Remove ${c.productName}`}
                  onClick={() => db.cart.delete(c.id)}
                >
                  <Trash2 aria-hidden className="size-5" strokeWidth={1.5} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="sticky bottom-0 flex flex-col gap-3 border-t border-line bg-surface p-4">
        <p className="flex items-baseline justify-between text-base">
          Total
          <span className="text-[28px] font-bold tabular-nums" data-testid="cart-total">
            {formatPhp(cartTotal(cart))}
          </span>
        </p>
        <div className="flex flex-wrap gap-3">
          <Button size="kiosk" variant="ghost" onClick={onBack}>
            Back to menu
          </Button>
          <Button
            size="kiosk"
            variant="primary"
            className="flex-1"
            disabled={missing.size > 0}
            onClick={() => onPay("cash")}
          >
            Cash
          </Button>
          <Button
            size="kiosk"
            variant="secondary"
            className="flex-1"
            disabled={missing.size > 0}
            onClick={() => onPay("gcash")}
          >
            GCash
          </Button>
        </div>
      </div>
    </>
  );
}
