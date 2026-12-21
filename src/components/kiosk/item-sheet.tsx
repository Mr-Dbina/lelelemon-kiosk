"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { formatPhp } from "@/lib/money";
import { addonAvailable, variantAvailable } from "@/lib/sync/availability";
import type { ProductRow } from "@/lib/sync/dexie";
import type { KioskData } from "./use-kiosk-data";

const option =
  "flex min-h-kiosk flex-1 flex-col items-center justify-center rounded border px-4 py-2 text-base transition-colors duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-60";
const optionState = (on: boolean) =>
  on ? "border-text bg-option-hover font-semibold" : "border-field-line bg-surface hover:bg-raised";

/** E3: pick M/L and toggle nata and/or jelly (each at most once, FR-2), then Add. */
export function ItemSheet({
  product,
  data,
  onAdd,
  onClose,
}: {
  product: ProductRow | null;
  data: KioskData;
  onAdd: (product: ProductRow, variantId: string, addonIds: string[]) => Promise<void>;
  onClose: () => void;
}) {
  return (
    <Sheet open={product !== null} onClose={onClose} title={product?.name ?? ""}>
      {product && <Picker key={product.id} product={product} data={data} onAdd={onAdd} />}
    </Sheet>
  );
}

function Picker({
  product,
  data,
  onAdd,
}: {
  product: ProductRow;
  data: KioskData;
  onAdd: (product: ProductRow, variantId: string, addonIds: string[]) => Promise<void>;
}) {
  const { lines, catalog, stock, addons } = data;
  const okVariant = (id: string, ids: string[] = []) =>
    variantAvailable(id, ids, lines, catalog, stock);
  const [variantId, setVariantId] = useState(
    () => product.variants.find((v) => okVariant(v.id))?.id ?? null,
  );
  const [picked, setPicked] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);

  const variant = product.variants.find((v) => v.id === variantId);
  const total =
    (variant?.priceCentavos ?? 0) +
    addons.filter((a) => picked.includes(a.id)).reduce((s, a) => s + a.priceCentavos, 0);
  const canAdd = variant !== undefined && okVariant(variant.id, picked);

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-base font-semibold">Size</legend>
        <div className="flex gap-3">
          {product.variants.map((v) => {
            const ok = okVariant(v.id);
            return (
              <button
                key={v.id}
                type="button"
                aria-pressed={v.id === variantId}
                disabled={!ok}
                onClick={() => {
                  setVariantId(v.id);
                  setPicked((p) => p.filter((id) => okVariant(v.id, [id])));
                }}
                className={`${option} ${optionState(v.id === variantId)}`}
              >
                <span>{v.size === "M" ? "Medium" : "Large"}</span>
                <span className="font-bold tabular-nums">{formatPhp(v.priceCentavos)}</span>
                {!ok && <span className="text-[13px] text-text-2">Not available</span>}
              </button>
            );
          })}
        </div>
      </fieldset>
      {addons.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-base font-semibold">Add-ons</legend>
          <div className="flex gap-3">
            {addons.map((a) => {
              const on = picked.includes(a.id);
              const ok =
                on ||
                (variantId !== null &&
                  addonAvailable(a.id, variantId, picked, lines, catalog, stock));
              return (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={on}
                  disabled={!ok}
                  onClick={() =>
                    setPicked((p) => (on ? p.filter((id) => id !== a.id) : [...p, a.id]))
                  }
                  className={`${option} ${optionState(on)}`}
                >
                  <span>{a.name}</span>
                  <span className="tabular-nums">+{formatPhp(a.priceCentavos)}</span>
                  {!ok && <span className="text-[13px] text-text-2">Not available</span>}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      <Button
        variant="primary"
        size="kiosk"
        loading={adding}
        disabled={!canAdd}
        onClick={async () => {
          if (!variant || adding) return;
          setAdding(true);
          await onAdd(product, variant.id, picked);
        }}
      >
        Add · {formatPhp(total)}
      </Button>
    </div>
  );
}
