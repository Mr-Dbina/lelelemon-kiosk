"use client";

import { liveQuery } from "dexie";
import { useEffect, useMemo, useState } from "react";
import { availableStock, toLines, toStockCatalog } from "@/lib/sync/availability";
import { getMeta, getSettings, type KioskDB } from "@/lib/sync/dexie";
import { SyncEngine, type SyncPhase } from "@/lib/sync/engine";

async function load(db: KioskDB) {
  const [
    series,
    products,
    recipes,
    addons,
    stock,
    pending,
    cart,
    settings,
    pendingCount,
    rejected,
    appKey,
    clockSkewMs,
  ] = await Promise.all([
    db.series.toArray(),
    db.products.toArray(),
    db.recipes.toArray(),
    db.addons.toArray(),
    db.stock.toArray(),
    db.localMovements.toArray(),
    db.cart.orderBy("addedAt").toArray(),
    getSettings(db),
    db.outbox.count(),
    db.outbox
      .orderBy("queuedAt")
      .filter((r) => Boolean(r.rejected))
      .toArray(),
    getMeta(db, "appKey"),
    getMeta(db, "clockSkewMs"),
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
    rejected,
    rejectedCount: rejected.length,
    clockSkewMs: clockSkewMs ?? null,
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

/**
 * Background sync while a key is set: on launch, on the browser "online" event, every 60 s, and
 * when trigger() is called (after an order, staff "Sync now"). Stops on unmount or when the key is
 * cleared by a 401.
 */
export function useSync(db: KioskDB | null, hasKey: boolean) {
  const [phase, setPhase] = useState<SyncPhase>("idle");
  const engine = useMemo(() => (db ? new SyncEngine(db, setPhase) : null), [db]);

  useEffect(() => {
    if (!engine || !hasKey) return;
    engine.start();
    const onOnline = () => void engine.trigger();
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
      engine.stop();
    };
  }, [engine, hasKey]);

  return { phase, engine };
}
