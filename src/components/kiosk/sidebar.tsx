"use client";

import { Citrus, CupSoda, GlassWater, LayoutGrid, Milk } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import type { SeriesRow } from "@/lib/sync/dexie";
import type { SyncPhase } from "@/lib/sync/engine";

const LONG_PRESS_MS = 800;
const SERIES_ICONS = [Citrus, CupSoda, Milk, GlassWater];

type PillState = "Online" | "Offline" | "Syncing" | "Paused";

/** E5 sync pill and notice: neutral --raised with text, never alarm red (Part B 2.3). */
export function SyncStatus({
  online,
  pendingCount,
  rejectedCount,
  phase,
}: {
  online: boolean;
  pendingCount: number;
  rejectedCount: number;
  phase: SyncPhase;
}) {
  const state: PillState = !online
    ? "Offline"
    : phase === "syncing"
      ? "Syncing"
      : rejectedCount > 0 || phase === "error"
        ? "Paused"
        : "Online";
  const notice = !online
    ? "Offline — orders saved on this device"
    : rejectedCount > 0
      ? `Sync paused — ${rejectedCount} ${rejectedCount === 1 ? "order needs" : "orders need"} review`
      : phase === "error"
        ? "Sync paused — check connection"
        : null;

  return (
    <div className="flex flex-col items-end gap-1">
      <span
        role="status"
        data-testid="sync-pill"
        className="inline-flex min-h-10 items-center gap-2 rounded-full bg-raised px-4 text-[13px] font-medium text-text"
      >
        {state}
        {pendingCount > 0 && <span>· {pendingCount} pending</span>}
      </span>
      {notice && (
        <p role="status" className="text-right text-[13px] text-text-2" data-testid="sync-notice">
          {notice}
        </p>
      )}
    </div>
  );
}

/**
 * Left rail (1024px+) or top bar (narrow): wordmark with the staff long-press menu, shop name and
 * the series categories.
 */
export function Sidebar({
  shopName,
  series,
  seriesId,
  onSeries,
  onChangeKey,
  onSyncNow,
  rejectedCount,
  onReviewRejected,
}: {
  shopName: string;
  series: SeriesRow[];
  seriesId: string | null;
  onSeries: (id: string | null) => void;
  onChangeKey: () => void;
  onSyncNow: () => Promise<string>;
  rejectedCount: number;
  onReviewRejected: () => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [menuOpen, setMenuOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);

  const startPress = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMenuOpen(true), LONG_PRESS_MS);
  };
  const cancelPress = () => clearTimeout(timer.current);

  const tabs = [
    { id: null, name: "All", Icon: LayoutGrid },
    ...series.map((s, i) => ({
      id: s.id,
      name: s.name,
      Icon: SERIES_ICONS[i % SERIES_ICONS.length] ?? CupSoda,
    })),
  ];

  return (
    <aside className="flex shrink-0 flex-col gap-3 border-b border-line bg-surface px-4 py-3 lg:w-36 lg:gap-6 lg:border-b-0 lg:border-r lg:px-3 lg:py-6">
      <div className="flex min-w-0 items-baseline gap-3 lg:flex-col lg:items-center lg:gap-1 lg:text-center">
        {/* Staff-only: long-press opens the device menu (SCR-12 entry point). */}
        <h1
          onPointerDown={startPress}
          onPointerUp={cancelPress}
          onPointerLeave={cancelPress}
          onContextMenu={(e) => e.preventDefault()}
          className="select-none font-display text-[26px] font-semibold leading-tight text-wordmark lg:text-[24px]"
          data-testid="wordmark"
        >
          Lelelemon
        </h1>
        <span className="min-w-0 truncate text-[13px] text-text-2 lg:line-clamp-2 lg:whitespace-normal">
          {shopName}
        </span>
      </div>
      <nav
        aria-label="Series"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:overflow-y-auto lg:px-0"
      >
        {tabs.map(({ id, name, Icon }) => (
          <button
            key={id ?? "all"}
            type="button"
            aria-pressed={seriesId === id}
            onClick={() => onSeries(id)}
            className={`flex min-h-kiosk shrink-0 items-center gap-2 rounded-full px-5 text-base font-medium transition-colors duration-150 ease-out lg:min-h-[76px] lg:flex-col lg:justify-center lg:gap-1 lg:rounded-2xl lg:px-2 lg:text-center lg:text-[13px] lg:leading-tight ${
              seriesId === id
                ? "bg-brand text-on-brand"
                : "bg-raised text-text hover:bg-option-hover lg:bg-transparent"
            }`}
          >
            <Icon aria-hidden className="size-5 shrink-0 lg:size-6" strokeWidth={1.5} />
            {name}
          </button>
        ))}
      </nav>
      <Sheet
        open={menuOpen}
        onClose={() => {
          setMenuOpen(false);
          setSyncStatus(null);
        }}
        title="Staff menu"
        placement="center"
      >
        <div className="flex flex-col gap-3">
          <Button
            size="kiosk"
            loading={syncing}
            onClick={async () => {
              setSyncing(true);
              setSyncStatus(await onSyncNow());
              setSyncing(false);
            }}
          >
            Sync now
          </Button>
          <Button
            size="kiosk"
            onClick={() => {
              setMenuOpen(false);
              onChangeKey();
            }}
          >
            Change key
          </Button>
          {rejectedCount > 0 && (
            <Button
              size="kiosk"
              onClick={() => {
                setMenuOpen(false);
                setSyncStatus(null);
                onReviewRejected();
              }}
            >
              Review rejected orders ({rejectedCount})
            </Button>
          )}
          <p role="status" className="min-h-6 text-base text-text-2">
            {syncStatus}
          </p>
        </div>
      </Sheet>
    </aside>
  );
}
