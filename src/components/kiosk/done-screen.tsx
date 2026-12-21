"use client";

import { CircleCheck } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { formatPhp } from "@/lib/money";
import type { CompletedOrder } from "@/lib/sync/order";

const AUTO_RETURN_MS = 8000;

/** SCR-5: local display number only; the server assigns the real order_no in Phase 5. */
export function DoneScreen({ order, onNew }: { order: CompletedOrder; onNew: () => void }) {
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    button.current?.focus();
    const t = setTimeout(onNew, AUTO_RETURN_MS);
    return () => clearTimeout(t);
  }, [onNew]);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <CircleCheck aria-hidden className="size-16 text-high" strokeWidth={1.5} />
      <h2 className="font-display text-[28px] font-semibold">Order #{order.localNo} saved</h2>
      <dl className="grid grid-cols-2 gap-x-8 gap-y-2 text-left text-base">
        <dt className="text-text-2">Total</dt>
        <dd className="text-right text-[20px] font-bold tabular-nums">
          {formatPhp(order.totalCentavos)}
        </dd>
        {order.changeCentavos !== null && (
          <>
            <dt className="text-text-2">Change</dt>
            <dd className="text-right text-[20px] font-bold tabular-nums" data-testid="done-change">
              {formatPhp(order.changeCentavos)}
            </dd>
          </>
        )}
        <dt className="text-text-2">Payment</dt>
        <dd className="text-right font-semibold">
          {order.paymentMethod === "CASH" ? "Cash" : "GCash"}
        </dd>
      </dl>
      <p role="status" className="text-base text-text-2">
        Saved on device — will sync automatically
      </p>
      <Button ref={button} variant="primary" size="kiosk" className="min-w-64" onClick={onNew}>
        New order
      </Button>
    </main>
  );
}
