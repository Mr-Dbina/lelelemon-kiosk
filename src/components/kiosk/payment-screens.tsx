"use client";

import { ArrowLeft, Banknote, Delete, QrCode } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Banner } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  cashEntryToCentavos,
  centavosToEntry,
  computeChangeCentavos,
  formatPhp,
  typeCashKey,
} from "@/lib/money";
import type { KioskDB } from "@/lib/sync/dexie";
import { cartTotal, completeOrder, orderErrorMessage, type CompletedOrder } from "@/lib/sync/order";
import type { KioskData } from "./use-kiosk-data";

export type PayMethod = "cash" | "gcash";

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
      Amount due
      <span className="text-[28px] font-bold tabular-nums text-text" data-testid="pay-total">
        {formatPhp(centavos)}
      </span>
    </p>
  );
}

const METHODS = [
  { id: "cash", label: "Cash", Icon: Banknote },
  { id: "gcash", label: "GCash", Icon: QrCode },
] as const;

/** SCR-3/SCR-4 after Charge: a Cash | GCash segmented choice over the matching payment body. */
export function PaymentScreen({
  db,
  data,
  method,
  onMethod,
  onBack,
  onDone,
}: {
  db: KioskDB;
  data: KioskData;
  method: PayMethod;
  onMethod: (m: PayMethod) => void;
  onBack: () => void;
  onDone: (o: CompletedOrder) => void;
}) {
  return (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4 lg:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button size="kiosk" variant="ghost" onClick={onBack} className="px-3">
          <ArrowLeft aria-hidden className="size-5" strokeWidth={1.5} />
          Back
        </Button>
        <h2 className="font-display text-[22px] font-semibold">Payment</h2>
        <div
          role="group"
          aria-label="Payment method"
          className="ml-auto flex gap-1 rounded-2xl bg-raised p-1"
        >
          {METHODS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={method === id}
              onClick={() => onMethod(id)}
              className={`inline-flex min-h-kiosk min-w-28 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition-colors duration-150 ease-out ${
                method === id ? "bg-surface text-text shadow-lift" : "text-text-2 hover:text-text"
              }`}
            >
              <Icon aria-hidden className="size-5" strokeWidth={1.5} />
              {label}
            </button>
          ))}
        </div>
      </div>
      {method === "cash" ? (
        <CashPanel db={db} data={data} onDone={onDone} />
      ) : (
        <GcashPanel db={db} data={data} onCash={() => onMethod("cash")} onDone={onDone} />
      )}
    </div>
  );
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0"];
const BILLS = [50, 100, 200, 500, 1000];
const keyClass =
  "inline-flex h-16 items-center justify-center rounded-xl border border-field-line bg-surface text-[24px] font-semibold tabular-nums hover:bg-raised";

/** SCR-3: on-screen keypad (physical keys too), pesos with optional centavos, live change. */
function CashPanel({
  db,
  data,
  onDone,
}: {
  db: KioskDB;
  data: KioskData;
  onDone: (o: CompletedOrder) => void;
}) {
  const [entry, setEntry] = useState("");
  const { pending, error, run } = useComplete(onDone);
  const total = cartTotal(data.cart);
  const cash = cashEntryToCentavos(entry) ?? 0;
  const diff = computeChangeCentavos(total, cash);

  const press = (k: string) => setEntry((e) => typeCashKey(e, k));
  const back = () => setEntry((e) => e.slice(0, -1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9.]$/.test(e.key)) setEntry((v) => typeCashKey(v, e.key));
      else if (e.key === "Backspace") setEntry((v) => v.slice(0, -1));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
      {/* Below lg the column dissolves so the readout can stay pinned over the keypad while typing. */}
      <div className="flex flex-col gap-3 max-lg:contents">
        <div
          data-testid="cash-readout"
          className="flex flex-col gap-3 rounded-2xl bg-surface p-4 max-lg:sticky max-lg:top-0 max-lg:z-10 max-lg:shadow-lift"
        >
          <Total centavos={total} />
          <div className="flex items-baseline justify-between gap-4 rounded-xl border border-field-line bg-control px-4 py-3">
            <span className="text-base text-text-2">Cash received</span>
            <output className="text-[28px] font-bold tabular-nums" data-testid="cash-display">
              {formatPhp(cash)}
            </output>
          </div>
          <div
            aria-live="polite"
            className={`flex items-baseline justify-between gap-4 rounded-xl px-4 py-3 ${
              diff > 0 ? "bg-brand text-on-brand" : "bg-raised"
            }`}
          >
            {diff < 0 ? (
              <>
                <span className="text-base font-semibold text-low">Short by</span>
                <span className="text-[28px] font-bold tabular-nums text-low" data-testid="short">
                  {formatPhp(-diff)}
                </span>
              </>
            ) : (
              <>
                <span className="text-base font-semibold">
                  {diff === 0 ? "Exact amount · Change" : "Change"}
                </span>
                <span
                  className="text-[40px] font-bold leading-none tabular-nums"
                  data-testid="change"
                >
                  {formatPhp(diff)}
                </span>
              </>
            )}
          </div>
        </div>
        {error && <Banner tone="error">{error}</Banner>}
        <Button
          size="kiosk"
          variant="primary"
          className="min-h-16 w-full rounded-2xl text-[20px]"
          disabled={diff < 0}
          loading={pending}
          onClick={() => run(() => completeOrder(db, { method: "CASH", cashCentavos: cash }))}
        >
          Complete order
        </Button>
      </div>
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Quick cash">
          <Button
            size="kiosk"
            className="rounded-xl"
            onClick={() => setEntry(centavosToEntry(total))}
          >
            Exact
          </Button>
          {BILLS.map((p) => (
            <Button
              key={p}
              size="kiosk"
              className="rounded-xl tabular-nums"
              onClick={() => setEntry(String(p))}
            >
              {formatPhp(p * 100).replace(".00", "")}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Cash keypad">
          {KEYS.map((k) => (
            <button key={k} type="button" onClick={() => press(k)} className={keyClass}>
              {k}
            </button>
          ))}
          <button type="button" aria-label="Delete last digit" onClick={back} className={keyClass}>
            <Delete aria-hidden className="size-6" strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </div>
  );
}

const qrSrc = (qr: string) => (qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`);

/** SCR-4: shows the cached GCash QR; cash stays available when none is set (FAIL-14). */
function GcashPanel({
  db,
  data,
  onCash,
  onDone,
}: {
  db: KioskDB;
  data: KioskData;
  onCash: () => void;
  onDone: (o: CompletedOrder) => void;
}) {
  const { pending, error, run } = useComplete(onDone);
  const qr = data.settings.gcashQr;

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <div className="rounded-2xl bg-surface p-4">
        <Total centavos={cartTotal(data.cart)} />
      </div>
      {qr ? (
        // eslint-disable-next-line @next/next/no-img-element -- data URL from IndexedDB; next/image cannot optimize it
        <img
          src={qrSrc(qr)}
          alt="GCash QR code for payment"
          className="mx-auto aspect-square w-full max-w-[360px] rounded-2xl border border-line bg-surface object-contain"
        />
      ) : (
        <Banner>No GCash QR set. Ask the owner, or take cash.</Banner>
      )}
      {error && <Banner tone="error">{error}</Banner>}
      {qr ? (
        <Button
          size="kiosk"
          variant="primary"
          className="min-h-16 rounded-2xl text-[20px]"
          loading={pending}
          onClick={() => run(() => completeOrder(db, { method: "GCASH" }))}
        >
          Payment received
        </Button>
      ) : (
        <Button
          size="kiosk"
          variant="primary"
          className="min-h-16 rounded-2xl text-[20px]"
          onClick={onCash}
        >
          Take cash
        </Button>
      )}
    </div>
  );
}
