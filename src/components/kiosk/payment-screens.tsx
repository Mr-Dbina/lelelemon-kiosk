"use client";

import { Delete } from "lucide-react";
import { useRef, useState } from "react";
import { Banner } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatPhp, pesosToCentavos } from "@/lib/money";
import type { KioskDB } from "@/lib/sync/dexie";
import { cartTotal, completeOrder, orderErrorMessage, type CompletedOrder } from "@/lib/sync/order";
import type { KioskData } from "./use-kiosk-data";

/** Shared submit guard: double taps are ignored, errors shown inline, nothing completes before the transaction resolves. */
function useComplete(onDone: (o: CompletedOrder) => void) {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (save: () => Promise<CompletedOrder>) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      onDone(await save());
    } catch (e) {
      setError(orderErrorMessage(e));
    } finally {
      busy.current = false;
      setPending(false);
    }
  };
  return { pending, error, run };
}

function Total({ centavos }: { centavos: number }) {
  return (
    <p className="flex items-baseline justify-between gap-4 text-base text-text-2">
      Total
      <span className="text-[28px] font-bold tabular-nums text-text" data-testid="pay-total">
        {formatPhp(centavos)}
      </span>
    </p>
  );
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0"];
const QUICK = [50, 100, 200, 500, 1000];

/** SCR-3: on-screen keypad only (no system keyboard), whole pesos, live change. */
export function CashScreen({
  db,
  data,
  onCancel,
  onDone,
}: {
  db: KioskDB;
  data: KioskData;
  onCancel: () => void;
  onDone: (o: CompletedOrder) => void;
}) {
  const [entry, setEntry] = useState("");
  const { pending, error, run } = useComplete(onDone);
  const total = cartTotal(data.cart);
  const cash = entry === "" ? null : pesosToCentavos(entry);
  const short = cash === null || cash < total;

  const type = (next: string) => {
    const value = (entry + next).replace(/^0+(?=\d)/, "");
    if (pesosToCentavos(value) !== null) setEntry(value); // over ₱100,000 is ignored
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 overflow-y-auto p-4">
      <h2 className="font-display text-[22px] font-semibold">Cash payment</h2>
      <Total centavos={total} />
      <div className="flex items-baseline justify-between gap-4 rounded border border-field-line bg-control px-4 py-3">
        <span className="text-base text-text-2">Cash received</span>
        <output
          aria-live="polite"
          className="text-[28px] font-bold tabular-nums"
          data-testid="cash-display"
        >
          {formatPhp(cash ?? 0)}
        </output>
      </div>
      <div className="flex flex-wrap gap-2">
        {QUICK.map((p) => (
          <Button key={p} size="kiosk" className="flex-1" onClick={() => setEntry(String(p))}>
            ₱{p}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Cash keypad">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => type(k)}
            className="h-16 rounded border border-field-line bg-surface text-[22px] font-semibold tabular-nums hover:bg-raised"
          >
            {k}
          </button>
        ))}
        <button
          type="button"
          aria-label="Delete last digit"
          onClick={() => setEntry((e) => e.slice(0, -1))}
          className="inline-flex h-16 items-center justify-center rounded border border-field-line bg-surface hover:bg-raised"
        >
          <Delete aria-hidden className="size-6" strokeWidth={1.5} />
        </button>
      </div>
      <p className="flex items-baseline justify-between gap-4 text-base text-text-2">
        Change
        <span className="text-[28px] font-bold tabular-nums text-text" data-testid="change">
          {formatPhp(short ? 0 : cash - total)}
        </span>
      </p>
      {short && cash !== null && (
        <p className="text-base font-medium text-low">Cash is less than total</p>
      )}
      {error && <Banner tone="error">{error}</Banner>}
      <div className="flex gap-3">
        <Button size="kiosk" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button
          size="kiosk"
          variant="primary"
          className="flex-1"
          disabled={short}
          loading={pending}
          onClick={() =>
            cash !== null && run(() => completeOrder(db, { method: "CASH", cashCentavos: cash }))
          }
        >
          Complete order
        </Button>
      </div>
    </div>
  );
}

const qrSrc = (qr: string) => (qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`);

/** SCR-4: shows the cached GCash QR; cash stays available when none is set (FAIL-14). */
export function GcashScreen({
  db,
  data,
  onCancel,
  onCash,
  onDone,
}: {
  db: KioskDB;
  data: KioskData;
  onCancel: () => void;
  onCash: () => void;
  onDone: (o: CompletedOrder) => void;
}) {
  const { pending, error, run } = useComplete(onDone);
  const qr = data.settings.gcashQr;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 overflow-y-auto p-4">
      <h2 className="font-display text-[22px] font-semibold">GCash payment</h2>
      <Total centavos={cartTotal(data.cart)} />
      {qr ? (
        // eslint-disable-next-line @next/next/no-img-element -- data URL from IndexedDB; next/image cannot optimize it
        <img
          src={qrSrc(qr)}
          alt="GCash QR code for payment"
          className="mx-auto aspect-square w-1/2 min-w-[320px] max-w-full rounded border border-line bg-surface object-contain"
        />
      ) : (
        <Banner>No GCash QR set. Ask the owner, or take cash.</Banner>
      )}
      {error && <Banner tone="error">{error}</Banner>}
      <div className="flex flex-wrap gap-3">
        <Button size="kiosk" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        {qr ? (
          <Button
            size="kiosk"
            variant="primary"
            className="flex-1"
            loading={pending}
            onClick={() => run(() => completeOrder(db, { method: "GCASH" }))}
          >
            Payment received
          </Button>
        ) : (
          <Button size="kiosk" variant="primary" className="flex-1" onClick={onCash}>
            Take cash
          </Button>
        )}
      </div>
    </div>
  );
}
