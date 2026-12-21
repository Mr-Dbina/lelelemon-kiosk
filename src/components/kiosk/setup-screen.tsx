"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { connect, MIN_KEY_LENGTH, type ConnectResult } from "@/lib/sync/catalog";
import type { KioskDB } from "@/lib/sync/dexie";

const messages: Record<Exclude<ConnectResult, "connected">, string> = {
  "too-short": `Key must be at least ${MIN_KEY_LENGTH} characters`,
  rejected: "Key not accepted",
  offline: "Connect to the internet once to set up this device",
  error: "Something went wrong. Please try again.",
};

/** SCR-12: binds the device with the kiosk key. The key lives only in Dexie meta.appKey. */
export function SetupScreen({
  db,
  pendingCount,
  onCancel,
}: {
  db: KioskDB;
  pendingCount: number;
  onCancel?: () => void;
}) {
  const [key, setKey] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (checking) return;
    setChecking(true);
    setStatus(null);
    const result = await connect(db, key).catch((): ConnectResult => "error");
    setChecking(false);
    if (result === "connected") {
      setKey("");
      setStatus("Connected");
      onCancel?.();
    } else setStatus(messages[result]);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-page p-6">
      <Card className="flex w-full max-w-[420px] flex-col gap-4 p-6">
        <h1 className="font-display text-[28px] font-semibold leading-tight text-wordmark">
          Lelelemon
        </h1>
        <p className="text-base text-text-2">Enter the kiosk key given by the owner</p>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <label className="flex flex-col gap-2 text-base font-medium">
            Kiosk key
            <input
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              aria-describedby="setup-status"
              className="min-h-kiosk rounded border border-field-line bg-control px-4 text-base text-text"
            />
          </label>
          <Button
            type="submit"
            variant="primary"
            size="kiosk"
            loading={checking}
            disabled={key.trim().length < MIN_KEY_LENGTH}
          >
            Connect
          </Button>
          {onCancel && (
            <Button size="kiosk" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          )}
        </form>
        <p id="setup-status" role="status" className="min-h-6 text-base text-text-2">
          {status}
        </p>
        {pendingCount > 0 && (
          <p className="text-[13px] text-muted">
            {pendingCount} {pendingCount === 1 ? "order is" : "orders are"} saved on this device and
            will sync after you connect.
          </p>
        )}
      </Card>
    </main>
  );
}
