"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";

const LONG_PRESS_MS = 800;

/** E5 sync pill: neutral --raised with text, never alarm red (Part B 2.3). Phase 5 adds Syncing/Paused. */
function SyncPill({ online, pendingCount }: { online: boolean; pendingCount: number }) {
  return (
    <span
      role="status"
      data-testid="sync-pill"
      className="inline-flex min-h-10 items-center gap-2 rounded-full bg-raised px-4 text-[13px] font-medium text-text"
    >
      {online ? "Online" : "Offline"}
      {pendingCount > 0 && <span>· {pendingCount} pending</span>}
    </span>
  );
}

export function TopBar({
  shopName,
  online,
  pendingCount,
  onChangeKey,
  onSyncNow,
}: {
  shopName: string;
  online: boolean;
  pendingCount: number;
  onChangeKey: () => void;
  onSyncNow: () => Promise<string>;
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

  return (
    <header className="flex flex-col gap-2 border-b border-line bg-surface px-4 py-3">
      <div className="flex items-center gap-4">
        {/* Staff-only: long-press opens the device menu (SCR-12 entry point). */}
        <h1
          onPointerDown={startPress}
          onPointerUp={cancelPress}
          onPointerLeave={cancelPress}
          onContextMenu={(e) => e.preventDefault()}
          className="select-none font-display text-[28px] font-semibold leading-tight text-wordmark"
          data-testid="wordmark"
        >
          Lelelemon
        </h1>
        <span className="truncate text-base text-text-2">{shopName}</span>
        <span className="ml-auto">
          <SyncPill online={online} pendingCount={pendingCount} />
        </span>
      </div>
      {!online && (
        <p role="status" className="text-[13px] text-text-2">
          Offline — orders saved on this device
        </p>
      )}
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
          <p role="status" className="min-h-6 text-base text-text-2">
            {syncStatus}
          </p>
        </div>
      </Sheet>
    </header>
  );
}
