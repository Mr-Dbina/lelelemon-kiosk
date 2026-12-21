"use client";

import { useEffect, useMemo, useState } from "react";
import { Toast } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { rowClass, Table, Td, Th } from "@/components/ui/table";
import { parsePesos } from "@/lib/money";
import { sanitizeNumber } from "@/lib/numeric";
import { ApiError, sendJson, useApi } from "./api";
import { ErrorState, PageHeader } from "./states";

type Price = { id: string; priceCentavos: number };
type Data = {
  series: {
    id: string;
    name: string;
    products: { id: string; name: string; variants: (Price & { size: string })[] }[];
  }[];
  addons: (Price & { name: string })[];
  version: number;
};

const toPesos = (c: number) => (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));
const INVALID = "Enter a price like 49 or 49.50.";

// SCR-9 (US-10, FLOW-5): edit drafts in pesos, save every change at once, guard unsaved edits.
export function Prices() {
  const { data, error, reload } = useApi<Data>("/api/v1/admin/prices");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const [toast, setToast] = useState<string | null>(null);

  const original = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of data?.series ?? [])
      for (const p of s.products) for (const v of p.variants) map.set(v.id, v.priceCentavos);
    for (const a of data?.addons ?? []) map.set(a.id, a.priceCentavos);
    return map;
  }, [data]);

  const changes = Object.entries(draft).filter(
    ([id, text]) => parsePesos(text) !== original.get(id),
  );
  const invalid = changes.some(([, text]) => parsePesos(text) === null);
  const dirty = changes.length > 0;

  // Unsaved-changes guard: browser close/reload and in-app links.
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (link && !window.confirm("Discard unsaved price changes?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  async function save() {
    if (invalid || !dirty) return;
    const isAddon = new Set(data?.addons.map((a) => a.id));
    const rows = changes.map(([id, text]) => ({ id, priceCentavos: parsePesos(text)! }));
    setPending(true);
    setSaveError(undefined);
    try {
      await sendJson("/api/v1/admin/prices", "PATCH", {
        variants: rows.filter((r) => !isAddon.has(r.id)),
        addons: rows.filter((r) => isAddon.has(r.id)),
      });
      setDraft({});
      setToast("Prices updated. Kiosk will get them on next sync.");
      reload();
    } catch (e) {
      setSaveError(e instanceof ApiError ? e.message : String(e));
    }
    setPending(false);
  }

  const input = (p: Price, label: string) => {
    const value = draft[p.id] ?? toPesos(p.priceCentavos);
    const bad = parsePesos(value) === null;
    return (
      <div className="flex flex-col gap-1">
        <div className="flex w-32 items-center gap-1">
          <span aria-hidden className="text-sm text-text-2">
            ₱
          </span>
          <input
            aria-label={label}
            inputMode="decimal"
            value={value}
            onChange={(e) =>
              setDraft((d) => ({ ...d, [p.id]: sanitizeNumber(e.target.value, { decimals: 2 }) }))
            }
            autoComplete="off"
            aria-invalid={bad}
            aria-describedby={bad ? `${p.id}-error` : undefined}
            className={`${inputClass} text-right tabular-nums`}
          />
        </div>
        {bad && (
          <p id={`${p.id}-error`} className="text-xs text-low">
            {INVALID}
          </p>
        )}
      </div>
    );
  };

  return (
    <>
      <PageHeader title="Prices" />
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data ? (
        !error && <Skeleton className="h-96 w-full" />
      ) : (
        <div className="flex flex-col gap-6 pb-24">
          {data.series.map((s) => (
            <section key={s.id} aria-labelledby={`series-${s.id}`} className="flex flex-col gap-3">
              <h2 id={`series-${s.id}`} className="font-display text-[22px] font-semibold">
                {s.name}
              </h2>
              <Table label={`${s.name} prices`}>
                <thead>
                  <tr>
                    <Th>Product</Th>
                    <Th>Medium</Th>
                    <Th>Large</Th>
                  </tr>
                </thead>
                <tbody>
                  {s.products.map((p) => (
                    <tr key={p.id} className={rowClass}>
                      <Td className="min-w-48 font-medium">{p.name}</Td>
                      {(["M", "L"] as const).map((size) => {
                        const v = p.variants.find((x) => x.size === size);
                        return (
                          <Td key={size}>
                            {v
                              ? input(v, `${p.name} ${size === "M" ? "Medium" : "Large"} price`)
                              : "—"}
                          </Td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </Table>
            </section>
          ))}
          <section aria-labelledby="addons-heading" className="flex flex-col gap-3">
            <h2 id="addons-heading" className="font-display text-[22px] font-semibold">
              Add-ons
            </h2>
            <Table label="Add-on prices">
              <thead>
                <tr>
                  <Th>Add-on</Th>
                  <Th>Price per drink</Th>
                </tr>
              </thead>
              <tbody>
                {data.addons.map((a) => (
                  <tr key={a.id} className={rowClass}>
                    <Td className="min-w-48 font-medium">{a.name}</Td>
                    <Td>{input(a, `${a.name} price`)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </section>
        </div>
      )}

      {dirty && (
        <div
          role="region"
          aria-label="Unsaved changes"
          className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface sm:left-16 lg:left-60"
        >
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <p className="text-sm font-medium" aria-live="polite">
              {changes.length} unsaved {changes.length === 1 ? "change" : "changes"}
              {saveError && <span className="block text-low">{saveError}</span>}
              {invalid && (
                <span className="block text-low">Fix the highlighted prices to save.</span>
              )}
            </p>
            <div className="flex w-full gap-2 sm:w-auto">
              <Button
                className="min-h-11 flex-1 sm:flex-none"
                disabled={pending}
                onClick={() => setDraft({})}
              >
                Discard
              </Button>
              <Button
                variant="primary"
                className="min-h-11 flex-1 sm:flex-none"
                loading={pending}
                disabled={invalid}
                onClick={save}
              >
                Save changes
              </Button>
            </div>
          </div>
        </div>
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
