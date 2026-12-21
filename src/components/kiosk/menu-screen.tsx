"use client";

import { useCallback, useState } from "react";
import { Toast } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatPhp } from "@/lib/money";
import { productAvailable } from "@/lib/sync/availability";
import { addToCart } from "@/lib/sync/cart";
import type { KioskDB, ProductRow } from "@/lib/sync/dexie";
import { cartTotal } from "@/lib/sync/order";
import { ItemSheet } from "./item-sheet";
import type { KioskData } from "./use-kiosk-data";

/** SCR-1 body: series tabs, drink grid, item sheet and sticky cart bar. */
export function MenuScreen({
  db,
  data,
  onCheckout,
}: {
  db: KioskDB;
  data: KioskData;
  onCheckout: () => void;
}) {
  const [seriesId, setSeriesId] = useState<string | null>(null);
  const [open, setOpen] = useState<ProductRow | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const { series, products, cart, lines, catalog, stock } = data;
  const shown = seriesId ? products.filter((p) => p.seriesId === seriesId) : products;
  const count = cart.reduce((s, c) => s + c.qty, 0);
  const tabs = [{ id: null, name: "All" }, ...series];

  return (
    <>
      <nav
        aria-label="Series"
        className="flex gap-2 overflow-x-auto border-b border-line px-4 py-3"
      >
        {tabs.map((s) => (
          <button
            key={s.id ?? "all"}
            type="button"
            aria-pressed={seriesId === s.id}
            onClick={() => setSeriesId(s.id)}
            className={`min-h-kiosk shrink-0 rounded-full px-5 text-base font-medium transition-colors duration-150 ease-out ${
              seriesId === s.id
                ? "bg-brand text-on-brand"
                : "bg-raised text-text hover:bg-option-hover"
            }`}
          >
            {s.name}
          </button>
        ))}
      </nav>

      <div className="flex-1 overflow-y-auto p-4">
        {products.length === 0 ? (
          <p className="p-8 text-center text-base text-text-2">
            No menu yet. Add products in admin.
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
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
                    className={`flex h-full min-h-[120px] w-full flex-col items-start justify-between gap-3 rounded border border-line bg-surface p-4 text-left ${
                      ok ? "hover:bg-raised" : "cursor-not-allowed opacity-60"
                    }`}
                  >
                    <span className="line-clamp-2 text-base font-semibold">{p.name}</span>
                    <span className="flex w-full items-center justify-between gap-2">
                      {p.variants.length > 0 && (
                        <span className="text-[20px] font-bold tabular-nums">
                          <span className="text-[13px] font-normal text-text-2">from </span>
                          {formatPhp(from)}
                        </span>
                      )}
                      {!ok && <Badge>Not available</Badge>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="sticky bottom-0 border-t border-line bg-surface p-4">
        {count === 0 ? (
          <p className="flex min-h-kiosk items-center text-base text-text-2">
            Tap a drink to start.
          </p>
        ) : (
          <Button variant="primary" size="kiosk" className="w-full" onClick={onCheckout}>
            {count} {count === 1 ? "item" : "items"} · {formatPhp(cartTotal(cart))} · Checkout
          </Button>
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
