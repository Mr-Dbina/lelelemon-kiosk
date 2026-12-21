"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Banner } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb, getMeta, setMeta, type KioskDB } from "@/lib/sync/dexie";
import type { SyncResult } from "@/lib/sync/engine";
import type { CompletedOrder } from "@/lib/sync/order";
import { CartScreen } from "./cart-screen";
import { DoneScreen } from "./done-screen";
import { MenuScreen } from "./menu-screen";
import { CashScreen, GcashScreen } from "./payment-screens";
import { SetupScreen } from "./setup-screen";
import { TopBar } from "./top-bar";
import { useKioskData, useOnline, useSync } from "./use-kiosk-data";

type Screen = "menu" | "cart" | "cash" | "gcash" | { done: CompletedOrder };

const syncMessages: Record<SyncResult, string> = {
  updated: "Menu updated",
  unchanged: "Menu is up to date",
  unauthorized: "Key not accepted",
  offline: "Offline — try again when connected",
  error: "Something went wrong. Please try again.",
  "no-key": "Key not accepted",
};

/** One client route so the precached /kiosk shell covers every screen offline. */
export function KioskApp() {
  const [db, setDb] = useState<KioskDB | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [persistDenied, setPersistDenied] = useState(false);
  const [changingKey, setChangingKey] = useState(false);
  const [screen, setScreen] = useState<Screen>("menu");
  const restored = useRef(false);
  const data = useKioskData(db);
  const online = useOnline();
  const { phase, engine } = useSync(db, data?.hasKey ?? false);

  // Storage check and persistence request (FAIL-2). useSync runs the launch sync once a key is set.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const candidate = getDb();
      try {
        if (typeof indexedDB === "undefined") throw new Error("no IndexedDB");
        await candidate.open();
      } catch {
        if (!cancelled) setBlocked(true);
        return;
      }
      if (cancelled) return;
      setDb(candidate);
      if (!(await getMeta(candidate, "persistAsked"))) {
        await setMeta(candidate, "persistAsked", true);
        const granted = await navigator.storage?.persist?.().catch(() => false);
        if (!granted && !cancelled) setPersistDenied(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const pendingCount = data?.pendingCount ?? 0;
  useEffect(() => {
    if (pendingCount === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pendingCount]);

  // A reload with items in the cart returns to the cart (Part A Section 5).
  useEffect(() => {
    if (!data || restored.current) return;
    restored.current = true;
    if (data.cart.length > 0) setScreen("cart");
  }, [data]);

  const toMenu = useCallback(() => setScreen("menu"), []);
  const syncNow = useCallback(
    async () => (engine ? syncMessages[await engine.trigger()] : ""),
    [engine],
  );
  // FLOW-1: the order is already saved locally; push it without blocking the done screen.
  const onDone = useCallback(
    (done: CompletedOrder) => {
      setScreen({ done });
      void engine?.trigger();
    },
    [engine],
  );

  if (blocked)
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <Banner tone="error" className="max-w-md text-center">
          This browser cannot save orders offline.
        </Banner>
      </main>
    );

  if (!db || !data)
    return (
      <main
        aria-busy
        className="grid min-h-screen grid-cols-2 gap-4 p-4 md:grid-cols-3 xl:grid-cols-4"
      >
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-[120px]" />
        ))}
      </main>
    );

  if (!data.hasKey || changingKey)
    return (
      <SetupScreen
        db={db}
        pendingCount={data.pendingCount}
        onCancel={data.hasKey ? () => setChangingKey(false) : undefined}
      />
    );

  if (!data.hasCatalog)
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <Banner className="max-w-md text-center">Menu not downloaded. Connect once to load.</Banner>
      </main>
    );

  return (
    <div className="flex h-dvh flex-col bg-page">
      <TopBar
        shopName={data.settings.shopName}
        online={online}
        pendingCount={data.pendingCount}
        rejectedCount={data.rejectedCount}
        phase={phase}
        onChangeKey={() => setChangingKey(true)}
        onSyncNow={syncNow}
      />
      {persistDenied && (
        <div className="flex items-center gap-3 border-b border-line bg-raised px-4 py-2 text-[13px] text-text-2">
          <span className="flex-1">
            This browser may clear saved orders when storage is low. Sync before closing the shop.
          </span>
          <Button variant="ghost" size="kiosk" onClick={() => setPersistDenied(false)}>
            Dismiss
          </Button>
        </div>
      )}
      <main className="flex min-h-0 flex-1 flex-col">
        {screen === "menu" && (
          <MenuScreen db={db} data={data} onCheckout={() => setScreen("cart")} />
        )}
        {screen === "cart" && (
          <CartScreen db={db} data={data} onBack={toMenu} onPay={(m) => setScreen(m)} />
        )}
        {screen === "cash" && (
          <CashScreen db={db} data={data} onCancel={() => setScreen("cart")} onDone={onDone} />
        )}
        {screen === "gcash" && (
          <GcashScreen
            db={db}
            data={data}
            onCancel={() => setScreen("cart")}
            onCash={() => setScreen("cash")}
            onDone={onDone}
          />
        )}
        {typeof screen === "object" && <DoneScreen order={screen.done} onNew={toMenu} />}
      </main>
    </div>
  );
}
