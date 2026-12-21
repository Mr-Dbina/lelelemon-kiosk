"use client";

import { CircleCheck } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { formatPhp } from "@/lib/money";
import type { CompletedOrder } from "@/lib/sync/order";

const AUTO_RETURN_MS = 8000;

/** SCR-5: local display number only; the server assigns the real order_no in Phase 5. Tap anywhere for the next order. */
export function DoneScreen({ order, onNew }: { order: CompletedOrder; onNew: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const change = order.changeCentavos;

  useEffect(() => {
    button.current?.focus();
    const t = setTimeout(onNew, AUTO_RETURN_MS);
    return () => clearTimeout(t);
  }, [onNew]);

  return (
    <div
      onClick={onNew}
      className="flex flex-1 cursor-pointer flex-col items-center justify-center gap-4 overflow-y-auto p-6 text-center"
    >
      <CircleCheck aria-hidden className="size-16 text-high" strokeWidth={1.5} />
      <h2 className="font-display text-[28px] font-semibold">Order #{order.localNo} saved</h2>
      <dl className="grid w-full max-w-sm grid-cols-2 gap-x-8 gap-y-2 rounded-2xl bg-surface p-5 text-left text-base">
        <dt className="text-text-2">Amount due</dt>
        <dd className="text-right text-[20px] font-bold tabular-nums" data-testid="done-total">
          {formatPhp(order.totalCentavos)}
        </dd>
        {change !== null ? (
          <>
            <dt className="text-text-2">Cash received</dt>
            <dd className="text-right text-[20px] font-bold tabular-nums" data-testid="done-cash">
              {formatPhp(order.totalCentavos + change)}
            </dd>
            <dt className="self-center font-semibold">Change</dt>
            <dd
              className="text-right text-[32px] font-bold leading-tight tabular-nums"
              data-testid="done-change"
            >
              {formatPhp(change)}
            </dd>
          </>
        ) : (
          <>
            <dt className="text-text-2">Payment</dt>
            <dd className="text-right font-semibold">GCash</dd>
          </>
        )}
      </dl>
      <p role="status" className="text-base text-text-2">
        Saved on device — will sync automatically
      </p>
      <Button ref={button} variant="primary" size="kiosk" className="min-w-64" onClick={onNew}>
        New order
      </Button>
    </div>
  );
}
