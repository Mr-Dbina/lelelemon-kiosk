import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addToCart } from "@/lib/sync/cart";
import { storeCatalog } from "@/lib/sync/catalog";
import { getMeta, KioskDB, setMeta, type OrderPayload } from "@/lib/sync/dexie";
import {
  backoffDelay,
  BACKOFF_MAX_MS,
  CHUNK_SIZE,
  flushOutbox,
  INTERVAL_MS,
  SyncEngine,
  syncOnce,
} from "@/lib/sync/engine";
import { completeOrder } from "@/lib/sync/order";
import { apiCatalog, INGREDIENT } from "../fixtures/catalog";

const KEY = "valid-key-0123456789";
const classic = apiCatalog.catalog.products[1]!;
const nata = apiCatalog.catalog.addons[0]!;

let db: KioskDB;

beforeEach(async () => {
  db = new KioskDB(`sync-${crypto.randomUUID()}`);
  await storeCatalog(db, apiCatalog);
  await setMeta(db, "appKey", KEY);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

/** Classic M (+ nata) paid with exact cash. */
async function order(withNata = false) {
  await addToCart(db, classic, classic.variants[0]!, withNata ? [nata] : []);
  const total = 3900 + (withNata ? 1000 : 0);
  return completeOrder(db, { method: "CASH", cashCentavos: total });
}

type Handler = (orders: OrderPayload[]) => Response | Promise<Response>;

/** Routes API-1 to `push`; API-2 answers "unchanged" with the fixture stock. Records each push. */
function server(push: Handler) {
  const pushes: OrderPayload[][] = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.startsWith("/api/v1/sync/orders")) {
      const { orders } = JSON.parse(String(init?.body)) as { orders: OrderPayload[] };
      pushes.push(orders);
      return push(orders);
    }
    return Response.json({ version: 1, changed: false, stock: apiCatalog.stock });
  });
  return { spy, pushes };
}

const acceptAll: Handler = (orders) =>
  Response.json({ accepted: orders.map((o) => o.id), duplicates: [], rejected: [] });

describe("flushOutbox", () => {
  it("sends FIFO with the key header, never the local number, then clears outbox and its movements", async () => {
    const a = await order();
    const b = await order(true);
    const { spy, pushes } = server(acceptAll);

    expect(await flushOutbox(db, KEY)).toBe("done");

    expect(pushes[0]!.map((o) => o.id)).toEqual([a.id, b.id]);
    const init = spy.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>)["x-kiosk-key"]).toBe(KEY);
    expect(String(init.body)).not.toContain("localNo");
    expect(await db.outbox.count()).toBe(0);
    expect(await db.localMovements.count()).toBe(0);
  });

  it("acks duplicates like accepted, and only the acked order's movements go", async () => {
    const a = await order();
    const b = await order(true);
    server((orders) => Response.json({ accepted: [], duplicates: [orders[0]!.id], rejected: [] }));

    await flushOutbox(db, KEY);

    expect((await db.outbox.toArray()).map((r) => r.id)).toEqual([b.id]);
    const left = await db.localMovements.toArray();
    expect(left.every((m) => m.orderId === b.id)).toBe(true);
    expect(left.some((m) => m.ingredientId === INGREDIENT.nata)).toBe(true);
    expect(a.id).not.toBe(b.id);
  });

  it("folds acked movements into the snapshot so availability does not jump", async () => {
    await order(true);
    const before = await db.stock.get(INGREDIENT.lemonadeBase);
    server(acceptAll);
    await flushOutbox(db, KEY);
    // 180 ml base and 1 nata moved from pending into the snapshot.
    expect((await db.stock.get(INGREDIENT.lemonadeBase))?.qty).toBe(before!.qty - 180);
    expect((await db.stock.get(INGREDIENT.nata))?.qty).toBe(apiCatalog.stock[INGREDIENT.nata]! - 1);
  });

  it("chunks by 25 and keeps later chunks queued when one fails (partial flush)", async () => {
    for (let i = 0; i < CHUNK_SIZE + 3; i++) await order();
    let call = 0;
    const { pushes } = server((orders) =>
      call++ === 0 ? acceptAll(orders) : new Response("down", { status: 503 }),
    );

    expect(await flushOutbox(db, KEY)).toBe("error");
    expect(pushes.map((p) => p.length)).toEqual([CHUNK_SIZE, 3]);
    expect(await db.outbox.count()).toBe(3);
    expect(
      await db.localMovements
        .where("orderId")
        .anyOf(pushes[1]!.map((o) => o.id))
        .count(),
    ).toBeGreaterThan(0);
  });

  it("keeps orders queued on 5xx and when offline", async () => {
    await order();
    server(() => new Response("", { status: 500 }));
    expect(await flushOutbox(db, KEY)).toBe("error");
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await flushOutbox(db, KEY)).toBe("offline");
    expect(await db.outbox.count()).toBe(1);
    expect(await db.localMovements.count()).toBeGreaterThan(0);
  });

  it("keeps rejected orders with code and message and never resends them", async () => {
    const a = await order();
    const { pushes } = server((orders) =>
      Response.json({
        accepted: [],
        duplicates: [],
        rejected: [{ id: orders[0]!.id, code: "TOTAL_MISMATCH", message: "bad" }],
      }),
    );
    await flushOutbox(db, KEY);
    expect((await db.outbox.get(a.id))?.rejected).toEqual({
      code: "TOTAL_MISMATCH",
      message: "bad",
    });

    await flushOutbox(db, KEY);
    expect(pushes).toHaveLength(1);
  });

  it("sends nothing when the outbox is empty", async () => {
    const { pushes } = server(acceptAll);
    expect(await flushOutbox(db, KEY)).toBe("done");
    expect(pushes).toHaveLength(0);
  });
});

describe("syncOnce", () => {
  it("401 on push clears the key and keeps the outbox and movements", async () => {
    await order();
    server(() => new Response("", { status: 401 }));
    expect(await syncOnce(db)).toBe("unauthorized");
    expect(await getMeta(db, "appKey")).toBeUndefined();
    expect(await db.outbox.count()).toBe(1);
    expect(await db.localMovements.count()).toBeGreaterThan(0);
  });

  it("pulls the catalog after a successful flush", async () => {
    await order();
    const { spy } = server(acceptAll);
    expect(await syncOnce(db)).toBe("unchanged");
    expect(spy.mock.calls.map((c) => String(c[0]).split("?")[0])).toEqual([
      "/api/v1/sync/orders",
      "/api/v1/sync/catalog",
    ]);
  });
});

describe("SyncEngine", () => {
  it("is single-flight: overlapping triggers never send concurrently or twice", async () => {
    await order();
    let inFlight = 0;
    let maxInFlight = 0;
    const { pushes } = server(async (orders) => {
      maxInFlight = Math.max(maxInFlight, ++inFlight);
      await new Promise((r) => setTimeout(r, 20));
      inFlight--;
      return acceptAll(orders);
    });
    const engine = new SyncEngine(db);
    const results = await Promise.all([engine.trigger(), engine.trigger(), engine.trigger()]);
    engine.stop();

    expect(maxInFlight).toBe(1);
    expect(pushes).toHaveLength(1); // the queued re-run finds an empty outbox
    expect(new Set(results)).toEqual(new Set(["unchanged"]));
  });

  it("backs off exponentially from 2 s to 5 min, and returns to 60 s after success", async () => {
    expect([1, 2, 3, 4].map(backoffDelay)).toEqual([2000, 4000, 8000, 16000]);
    expect(backoffDelay(50)).toBe(BACKOFF_MAX_MS);

    await order();
    const timeouts = vi.spyOn(globalThis, "setTimeout");
    let fail = true;
    server((orders) => (fail ? new Response("", { status: 502 }) : acceptAll(orders)));
    const delays = () => timeouts.mock.calls.map((c) => c[1]);
    const engine = new SyncEngine(db);
    engine.start();
    await engine.trigger();
    await engine.trigger();
    expect(delays()).toEqual(expect.arrayContaining([2000, 4000]));
    fail = false;
    await engine.trigger();
    engine.stop();
    expect(delays().at(-1)).toBe(INTERVAL_MS);
  });

  it("skips while the browser is offline without wedging, then syncs when online", async () => {
    await order();
    const { pushes } = server(acceptAll);
    vi.stubGlobal("navigator", { onLine: false });
    const engine = new SyncEngine(db);
    try {
      expect(await engine.trigger()).toBe("offline");
      expect(pushes).toHaveLength(0);
      vi.stubGlobal("navigator", { onLine: true });
      expect(await engine.trigger()).toBe("unchanged");
      expect(pushes).toHaveLength(1);
    } finally {
      engine.stop();
      vi.unstubAllGlobals();
    }
  });

  it("schedules nothing after a 401", async () => {
    await order();
    server(() => new Response("", { status: 401 }));
    const phases: string[] = [];
    const engine = new SyncEngine(db, (p) => phases.push(p));
    const timeouts = vi.spyOn(globalThis, "setTimeout");
    engine.start();
    expect(await engine.trigger()).toBe("unauthorized");
    engine.stop();
    expect(timeouts.mock.calls.some((c) => c[1] === INTERVAL_MS || c[1] === 2000)).toBe(false);
    expect(phases.at(-1)).toBe("idle");
  });
});
