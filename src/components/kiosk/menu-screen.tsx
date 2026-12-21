"use client";

import { useCallback, useState, type ReactNode } from "react";
import { Toast } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { formatPhp } from "@/lib/money";
import { productAvailable } from "@/lib/sync/availability";
import { addToCart } from "@/lib/sync/cart";
import type { KioskDB, ProductRow } from "@/lib/sync/dexie";
import { ItemSheet } from "./item-sheet";
import { Thumb } from "./thumb";
import type { KioskData } from "./use-kiosk-data";

/** SCR-1 center canvas: "Choose Order" header with sync status, drink grid and item sheet. */
export function MenuScreen({
  db,
  data,
  seriesId,
  status,
}: {
  db: KioskDB;
  data: KioskData;
  seriesId: string | null;
  status: ReactNode;
}) {
  const [open, setOpen] = useState<ProductRow | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const { series, products, lines, catalog, stock } = data;
  const shown = seriesId ? products.filter((p) => p.seriesId === seriesId) : products;

  return (
    <>
      <div className="flex-1 overflow-y-auto p-4 lg:p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="font-display text-[28px] font-semibold leading-tight">Choose Order</h2>
          {status}
        </div>
        {products.length === 0 ? (
          <p className="p-8 text-center text-base text-text-2">
            No menu yet. Add products in admin.
          </p>
        ) : (
          <ul
            aria-label="Drinks"
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4"
          >
            {shown.map((p) => {
              const ok = productAvailable(p, lines, catalog, stock);
              const from = Math.min(...p.variants.map((v) => v.priceCentavos));
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    title={p.name}
                    aria-disabled={!ok}
                    onClick={() => (ok ? setOpen(p) : setToast("Not available right now"))}
                    className={`flex h-full min-h-[200px] w-full flex-col items-center gap-2 rounded-2xl bg-surface p-4 text-center transition-shadow duration-150 ease-out ${
                      ok ? "hover:shadow-lift" : "cursor-not-allowed opacity-60"
                    }`}
                  >
                    <Thumb
                      seriesId={p.seriesId}
                      series={series}
                      image={p.image}
                      className="mb-1 size-20 rounded-full ring-1 ring-line sm:size-24"
                    />
                    <span className="line-clamp-2 text-base font-semibold leading-snug">
                      {p.name}
                    </span>
                    {p.variants.length > 0 && (
                      <span className="mt-auto text-[18px] font-bold tabular-nums">
                        <span className="text-[13px] font-normal text-text-2">from </span>
                        {formatPhp(from)}
                      </span>
                    )}
                    {!ok && <Badge>Not available</Badge>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ItemSheet
        product={open}
        data={data}
        onClose={() => setOpen(null)}
        onAdd={async (product, variantId, addonIds) => {
          const variant = product.variants.find((v) => v.id === variantId)!;
          await addToCart(
            db,
            product,
            variant,
            data.addons.filter((a) => addonIds.includes(a.id)),
          );
          setOpen(null);
        }}
      />
      <Toast message={toast} onDone={clearToast} />
    </>
  );
}
