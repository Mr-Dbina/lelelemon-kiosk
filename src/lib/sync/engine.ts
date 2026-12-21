import { z } from "zod";
import { netStock } from "@/lib/stock";
import { refreshCatalog, type RefreshResult } from "./catalog";
import { getMeta, type KioskDB } from "./dexie";

// Kiosk sync client (FR-9, FAIL-1, FAIL-10): push the outbox FIFO to API-1, then pull API-2.
// The key is read from meta.appKey per request and never logged or kept in memory.

export const CHUNK_SIZE = 25;
export const INTERVAL_MS = 60_000;
export const BACKOFF_MIN_MS = 2_000;
export const BACKOFF_MAX_MS = 300_000;

const ackSchema = z.object({
  accepted: z.array(z.string()),
  duplicates: z.array(z.string()),
  rejected: z.array(z.object({ id: z.string().nullable(), code: z.string(), message: z.string() })),
});

export type FlushResult = "done" | "unauthorized" | "offline" | "error";
export type SyncResult = RefreshResult;

/**
 * Server confirmed these orders (accepted or duplicate). In one Dexie transaction: drop the outbox
 * rows and only their local movements, and fold those movements into the snapshot so availability
 * does not jump up before the next catalog pull replaces it.
 */
export async function ackOrders(db: KioskDB, ids: string[]) {
  if (ids.length === 0) return;
  await db.transaction("rw", [db.outbox, db.localMovements, db.stock], async () => {
    const moves = await db.localMovements.where("orderId").anyOf(ids).toArray();
    const snapshot = await db.stock.toArray();
    const next = netStock(Object.fromEntries(snapshot.map((s) => [s.ingredientId, s.qty])), moves);
    await db.stock.bulkPut(
      Object.entries(next).map(([ingredientId, qty]) => ({ ingredientId, qty })),
    );
    await db.localMovements.where("orderId").anyOf(ids).delete();
    await db.outbox.bulkDelete(ids);
  });
}

/** Sends queued orders oldest first in chunks. Stops at the first failure; rejected orders are kept and skipped. */
export async function flushOutbox(db: KioskDB, key: string): Promise<FlushResult> {
  const queue = (await db.outbox.orderBy("queuedAt").toArray()).filter((r) => !r.rejected);
  for (let i = 0; i < queue.length; i += CHUNK_SIZE) {
    const chunk = queue.slice(i, i + CHUNK_SIZE);
    let res: Response;
    try {
      res = await fetch("/api/v1/sync/orders", {
        method: "POST",
        headers: { "content-type": "application/json", "x-kiosk-key": key },
        // payload only: the local display number never leaves the device.
        body: JSON.stringify({ orders: chunk.map((r) => r.payload) }),
        cache: "no-store",
      });
    } catch {
      return "offline";
    }
    if (res.status === 401) return "unauthorized";
    if (!res.ok) return "error";
    const ack = ackSchema.safeParse(await res.json().catch(() => null));
    if (!ack.success) return "error";

    const sent = new Set(chunk.map((r) => r.id));
    await ackOrders(
      db,
      [...ack.data.accepted, ...ack.data.duplicates].filter((id) => sent.has(id)),
    );
    for (const r of ack.data.rejected)
      if (r.id && sent.has(r.id))
        await db.outbox.update(r.id, { rejected: { code: r.code, message: r.message } });
  }
  return "done";
}

/** One full sync: flush, then pull. A 401 from either API clears the key and keeps the outbox. */
export async function syncOnce(db: KioskDB): Promise<SyncResult> {
  const key = await getMeta(db, "appKey");
  if (!key) return "no-key";
  const flushed = await flushOutbox(db, key);
  if (flushed === "unauthorized") {
    await db.meta.delete("appKey");
    return "unauthorized";
  }
  if (flushed !== "done") return flushed;
  return refreshCatalog(db);
}

export const backoffDelay = (failures: number) =>
  Math.min(BACKOFF_MIN_MS * 2 ** Math.max(0, failures - 1), BACKOFF_MAX_MS);

export type SyncPhase = "idle" | "syncing" | "error";

/**
 * Single-flight scheduler. trigger() runs now, or, while a run is in flight, joins it and queues one
 * more pass. After each run the next one is scheduled: 60 s on success, exponential backoff
 * (2 s to 5 min) on network/5xx failure, none after a 401.
 */
export class SyncEngine {
  private running: Promise<SyncResult> | null = null;
  private again = false;
  private failures = 0;
  private stopped = true;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly db: KioskDB,
    private readonly onPhase: (phase: SyncPhase) => void = () => {},
  ) {}

  start() {
    this.stopped = false;
    void this.trigger();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  trigger(): Promise<SyncResult> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    clearTimeout(this.timer);
    // Cleared in finally, not inside run(): run() can finish without awaiting (offline).
    this.running = this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<SyncResult> {
    // Browser says offline: no attempt, no backoff growth; the "online" event triggers the next run.
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      this.onPhase("idle");
      return "offline";
    }
    let result: SyncResult;
    do {
      this.again = false;
      this.onPhase("syncing");
      result = await syncOnce(this.db).catch((): SyncResult => "error");
    } while (this.again && (result === "updated" || result === "unchanged"));

    const ok = result === "updated" || result === "unchanged";
    const transient = result === "offline" || result === "error";
    this.failures = transient ? this.failures + 1 : 0;
    this.onPhase(transient ? "error" : "idle");
    if (!this.stopped && (ok || transient))
      this.timer = setTimeout(
        () => void this.trigger(),
        ok ? INTERVAL_MS : backoffDelay(this.failures),
      );
    return result;
  }
}
