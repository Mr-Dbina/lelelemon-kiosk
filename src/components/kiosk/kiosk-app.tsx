"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Banner } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPhp } from "@/lib/money";
import { isClockDrifted } from "@/lib/sync/clock";
import { getDb, getMeta, setMeta, type KioskDB } from "@/lib/sync/dexie";
import type { SyncResult } from "@/lib/sync/engine";
import { cartTotal, type CompletedOrder } from "@/lib/sync/order";
import { DoneScreen } from "./done-screen";
import { MenuScreen } from "./menu-screen";
import { OrderPanel } from "./order-panel";
import { PaymentScreen, type PayMethod } from "./payment-screens";
import { RejectedOrders } from "./rejected-orders";
import { SetupScreen } from "./setup-screen";
import { Sidebar, SyncStatus } from "./sidebar";
import { useKioskData, useOnline, useSync } from "./use-kiosk-data";

type Screen = "menu" | PayMethod | { done: CompletedOrder };

/** Matches Tailwind lg: the Order Menu is a side panel there and a drawer below it. */
const WIDE = "(min-width: 1024px)";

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
  const [seriesId, setSeriesId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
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

  // A reload with items in the cart returns to the cart (Part A Section 5): always visible when
  // wide, so only the narrow drawer needs reopening.
  useEffect(() => {
    if (!data || restored.current) return;
    restored.current = true;
    if (data.cart.length > 0 && !matchMedia(WIDE).matches) setDrawerOpen(true);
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

  const count = data.cart.reduce((s, c) => s + c.qty, 0);
  const charge = () => {
    setDrawerOpen(false);
    setScreen("cash");
  };

  return (
    <div className="flex h-dvh flex-col bg-page lg:flex-row">
      <Sidebar
        shopName={data.settings.shopName}
        series={data.series}
        seriesId={seriesId}
        onSeries={(id) => {
          setSeriesId(id);
          setScreen("menu");
        }}
        onChangeKey={() => setChangingKey(true)}
        onSyncNow={syncNow}
        rejectedCount={data.rejectedCount}
        onReviewRejected={() => setReviewOpen(true)}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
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
        {/* FAIL-12: non-blocking; hidden offline, clears on the next in-tolerance API-2 response. */}
        {online && isClockDrifted(data.clockSkewMs) && (
          <p
            role="status"
            data-testid="clock-drift"
            className="border-b border-line bg-raised px-4 py-2 text-[13px] text-text"
          >
            This device&apos;s clock is about {Math.round(Math.abs(data.clockSkewMs ?? 0) / 60_000)}{" "}
            minutes {(data.clockSkewMs ?? 0) > 0 ? "behind" : "ahead"}. Set the correct date and
            time so sales land on the right day.
          </p>
        )}
        <main className="flex min-h-0 flex-1 flex-col">
          {screen === "menu" && (
            <MenuScreen
              db={db}
              data={data}
              seriesId={seriesId}
              status={
                <SyncStatus
                  online={online}
                  pendingCount={data.pendingCount}
                  rejectedCount={data.rejectedCount}
                  phase={phase}
                />
              }
            />
          )}
          {(screen === "cash" || screen === "gcash") && (
            <PaymentScreen
              db={db}
              data={data}
              method={screen}
              onMethod={setScreen}
              onBack={toMenu}
              onDone={onDone}
            />
          )}
          {typeof screen === "object" && <DoneScreen order={screen.done} onNew={toMenu} />}
        </main>
        {screen === "menu" && (
          <div className="border-t border-line bg-surface p-4 lg:hidden">
            {count === 0 ? (
              <p className="flex min-h-kiosk items-center text-base text-text-2">
                Tap a drink to start.
              </p>
            ) : (
              <Button
                variant="primary"
                size="kiosk"
                className="w-full"
                onClick={() => setDrawerOpen(true)}
              >
                {count} {count === 1 ? "item" : "items"} · {formatPhp(cartTotal(data.cart))} · View
                order
              </Button>
            )}
          </div>
        )}
      </div>
      {screen === "menu" && (
        <aside className="hidden w-[320px] shrink-0 border-l border-line bg-surface lg:flex xl:w-[360px]">
          <OrderPanel db={db} data={data} onCharge={charge} />
        </aside>
      )}
      <Sheet
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Rejected orders"
        placement="center"
      >
        <RejectedOrders rows={data.rejected} />
      </Sheet>
      <Sheet
        open={drawerOpen && screen === "menu" && data.cart.length > 0}
        onClose={() => setDrawerOpen(false)}
        title="Order Menu"
      >
        <div className="-mx-6 -mb-6 flex max-h-[70dvh] flex-col">
          <OrderPanel db={db} data={data} onCharge={charge} bare />
        </div>
      </Sheet>
    </div>
  );
}
