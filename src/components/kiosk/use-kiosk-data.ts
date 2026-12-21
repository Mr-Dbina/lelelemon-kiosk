"use client";

import { liveQuery } from "dexie";
import { useEffect, useMemo, useState } from "react";
import { availableStock, toLines, toStockCatalog } from "@/lib/sync/availability";
import { getMeta, getSettings, type KioskDB } from "@/lib/sync/dexie";

async function load(db: KioskDB) {
  const [series, products, recipes, addons, stock, pending, cart, settings, pendingCount, appKey] =
    await Promise.all([
      db.series.toArray(),
      db.products.toArray(),
      db.recipes.toArray(),
      db.addons.toArray(),
      db.stock.toArray(),
      db.localMovements.toArray(),
      db.cart.orderBy("addedAt").toArray(),
      getSettings(db),
      db.outbox.count(),
      getMeta(db, "appKey"),
    ]);
  const catalogVersion = await getMeta(db, "catalogVersion");
  return {
    series: series.sort((a, b) => a.sortOrder - b.sortOrder),
    products: products.sort((a, b) => a.sortOrder - b.sortOrder),
    addons: addons.sort((a, b) => a.sortOrder - b.sortOrder),
    recipes,
    snapshot: stock,
    pending,
    cart,
    settings,
    pendingCount,
    // Only whether a key exists; the key itself never reaches React state.
    hasKey: Boolean(appKey),
    hasCatalog: catalogVersion !== undefined,
  };
}

/** Everything the kiosk screens read, re-evaluated whenever Dexie changes. */
export function useKioskData(db: KioskDB | null) {
  const [raw, setRaw] = useState<Awaited<ReturnType<typeof load>>>();

  useEffect(() => {
    if (!db) return;
    const sub = liveQuery(() => load(db)).subscribe({
      next: setRaw,
      error: (e: unknown) => console.error("Kiosk data query failed", e),
    });
    return () => sub.unsubscribe();
  }, [db]);

  return useMemo(() => {
    if (!raw) return undefined;
    return {
      ...raw,
      catalog: toStockCatalog(raw.products, raw.recipes, raw.addons),
      stock: availableStock(raw.snapshot, raw.pending),
      lines: toLines(raw.cart),
    };
  }, [raw]);
}

export type KioskData = NonNullable<ReturnType<typeof useKioskData>>;

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}
