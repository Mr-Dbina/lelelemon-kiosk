import "fake-indexeddb/auto";
import { existsSync } from "node:fs";
import { afterAll, describe, expect, it, vi } from "vitest";

// Launch criterion (Doc 1 5.3) + TEST-11 server side + FAIL-1/FAIL-10: 50 orders made with the network
// off are flushed by the real kiosk sync client (chunks of 25) into the real API-1 handler and stored
// exactly once, even when the first chunk's response is lost after the server committed it. Kiosk
// storage is fake IndexedDB; the server is the configured database. afterAll deletes every order made.
if (!process.env.DATABASE_URL && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!process.env.DATABASE_URL)("launch: 50 offline orders sync once", async () => {
  const { db } = await import("@/lib/db");
  const catalogRoute = (await import("@/app/api/v1/sync/catalog/route")).GET;
  const ordersRoute = (await import("@/app/api/v1/sync/orders/route")).POST;
  const { KioskDB, setMeta } = await import("@/lib/sync/dexie");
  const { catalogResponseSchema, storeCatalog } = await import("@/lib/sync/catalog");
  const { addToCart } = await import("@/lib/sync/cart");
  const { completeOrder } = await import("@/lib/sync/order");
  const { CHUNK_SIZE, flushOutbox } = await import("@/lib/sync/engine");
  const KEY = process.env.KIOSK_API_KEY!;
  const N = 50;

  const kiosk = new KioskDB(`launch-${crypto.randomUUID()}`);
  const ids: string[] = [];
  const counts = () =>
    Promise.all([
      db.order.count(),
      db.orderItem.count(),
      db.orderItemAddon.count(),
      db.stockMovement.count(),
    ]);
  const baseline = await counts();

  afterAll(async () => {
    vi.restoreAllMocks();
    await db.$transaction([
      db.stockMovement.deleteMany({ where: { orderId: { in: ids } } }),
      db.orderItemAddon.deleteMany({ where: { orderItem: { orderId: { in: ids } } } }),
      db.orderItem.deleteMany({ where: { orderId: { in: ids } } }),
      db.order.deleteMany({ where: { id: { in: ids } } }),
    ]);
    await kiosk.delete();
    expect(await counts()).toEqual(baseline);
  });

  it(
    "queues 50 orders offline, then a lost ack and a retry store each order and its stock once",
    { timeout: 120_000 },
    async () => {
      // Kiosk setup: real API-2 catalog, then local stock topped up so availability allows 50 sales
      // (the server records sales even below zero, as a real offline shift can).
      const body = catalogResponseSchema.parse(
        await (
          await catalogRoute(
            new Request("http://localhost/api/v1/sync/catalog", {
              headers: { "x-kiosk-key": KEY },
            }),
          )
        ).json(),
      );
      if (!body.changed) throw new Error("expected a full catalog");
      await storeCatalog(kiosk, body);
      await setMeta(kiosk, "appKey", KEY);
      await kiosk.stock.bulkPut(
        body.catalog.ingredients.map((i) => ({ ingredientId: i.id, qty: 1_000_000 })),
      );
      const product = body.catalog.products[0]!;
      const variant = product.variants[0]!;
      const recipeRows = body.catalog.recipes.filter((r) => r.variantId === variant.id).length;

      // Offline: completing orders never touches the network.
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"));
      for (let i = 0; i < N; i++) {
        await addToCart(kiosk, product, variant, []);
        ids.push((await completeOrder(kiosk, { method: "GCASH" })).id);
      }
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(await kiosk.outbox.count()).toBe(N);
      expect(await flushOutbox(kiosk, KEY)).toBe("offline");
      expect(await kiosk.outbox.count()).toBe(N);

      // Back online: API-1 is the real handler. The first response is dropped after the commit.
      let calls = 0;
      const sizes: number[] = [];
      fetchSpy.mockImplementation(async (input, init) => {
        const res = await ordersRoute(
          new Request(new URL(String(input), "http://localhost"), init),
        );
        sizes.push((JSON.parse(String(init?.body)) as { orders: unknown[] }).orders.length);
        if (calls++ === 0) throw new TypeError("connection reset after commit");
        return res;
      });
      expect(await flushOutbox(kiosk, KEY)).toBe("offline");
      expect(await kiosk.outbox.count()).toBe(N);
      expect(await flushOutbox(kiosk, KEY)).toBe("done");
      expect(sizes).toEqual([CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE]);
      expect(await kiosk.outbox.count()).toBe(0);
      expect(await kiosk.localMovements.count()).toBe(0);

      const stored = await db.order.findMany({
        where: { id: { in: ids } },
        include: { items: true, stockMovements: true },
      });
      expect(stored).toHaveLength(N);
      expect(new Set(stored.map((o) => o.orderNo)).size).toBe(N);
      for (const o of stored) {
        expect(o.items).toHaveLength(1);
        expect(o.stockMovements.filter((m) => m.reason === "sale")).toHaveLength(recipeRows);
      }
      const [orders, items, , movements] = await counts();
      expect(orders - baseline[0]!).toBe(N);
      expect(items - baseline[1]!).toBe(N);
      expect(movements - baseline[3]!).toBe(N * recipeRows);
    },
  );
});
