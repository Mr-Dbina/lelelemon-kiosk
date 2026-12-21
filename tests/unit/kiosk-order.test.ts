import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addToCart } from "@/lib/sync/cart";
import { connect, refreshCatalog, storeCatalog } from "@/lib/sync/catalog";
import { getMeta, KioskDB, setMeta } from "@/lib/sync/dexie";
import { completeOrder, orderErrorMessage, SAVE_FAILED } from "@/lib/sync/order";
import { apiCatalog, INGREDIENT } from "../fixtures/catalog";

const { products, addons } = apiCatalog.catalog;
const strawberry = products[0]!;
const classic = products[1]!;
const nata = addons[0]!;
const jelly = addons[1]!;

let db: KioskDB;

beforeEach(async () => {
  db = new KioskDB(`test-${crypto.randomUUID()}`);
  await storeCatalog(db, apiCatalog);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

const save = (cashCentavos: number) => completeOrder(db, { method: "CASH", cashCentavos });

describe("completeOrder", () => {
  it("TEST-12: a storage failure saves nothing, keeps the cart and shows the retry copy", async () => {
    await addToCart(db, classic, classic.variants[0]!, []);
    vi.spyOn(db.outbox, "add").mockRejectedValue(new DOMException("full", "QuotaExceededError"));

    const error = await save(10000).catch((e: unknown) => e);

    expect(orderErrorMessage(error)).toBe(SAVE_FAILED);
    expect(SAVE_FAILED).toBe("Order not saved. Try again.");
    expect(await db.outbox.count()).toBe(0);
    expect(await db.localMovements.count()).toBe(0);
    expect(await db.cart.count()).toBe(1);
    expect(await getMeta(db, "localOrderCounter")).toBeUndefined();
  });

  it("aggregates the same ingredient across cart lines into one movement (US-4, FR-7)", async () => {
    await addToCart(db, strawberry, strawberry.variants[0]!, [nata]);
    await addToCart(db, strawberry, strawberry.variants[0]!, [nata]); // qty 2, same line
    await addToCart(db, classic, classic.variants[0]!, [nata, jelly]);

    const done = await save(100000);
    const row = (await db.outbox.get(done.id))!;

    // 2 x (49 + 10) + (39 + 20) = 177 pesos
    expect(done.totalCentavos).toBe(17700);
    expect(done.changeCentavos).toBe(100000 - 17700);
    expect(row.payload.items).toHaveLength(2);
    const byIngredient = Object.fromEntries(
      row.payload.movements.map((m) => [m.ingredientId, m.qtyDelta]),
    );
    expect(row.payload.movements).toHaveLength(Object.keys(byIngredient).length);
    expect(byIngredient).toEqual({
      [INGREDIENT.cupM]: -3,
      [INGREDIENT.lemonadeBase]: -540,
      [INGREDIENT.flavorStrawberry]: -60,
      [INGREDIENT.nata]: -3,
      [INGREDIENT.jelly]: -1,
    });
    expect(row.payload.movements.every((m) => m.reason === "sale")).toBe(true);
    expect(await db.localMovements.count()).toBe(5);
    expect(await db.cart.count()).toBe(0);
  });

  it("locks each add-on's price snapshot in the payload even if the catalog price changes later (FR-20)", async () => {
    await addToCart(db, classic, classic.variants[0]!, [nata, jelly]);
    await db.addons.update(nata.id, { priceCentavos: nata.priceCentavos + 500 });

    const done = await save(100000);
    const item = (await db.outbox.get(done.id))!.payload.items[0]!;

    expect(item.addonIds).toEqual([nata.id, jelly.id]);
    expect(item.addonPricesCentavos).toEqual([nata.priceCentavos, jelly.priceCentavos]);
    expect(done.totalCentavos).toBe(
      classic.variants[0]!.priceCentavos + nata.priceCentavos + jelly.priceCentavos,
    );
  });

  it("increments the local display counter and never puts it in the payload", async () => {
    await addToCart(db, classic, classic.variants[0]!, []);
    const first = await save(3900);
    await addToCart(db, classic, classic.variants[1]!, []);
    const second = await completeOrder(db, { method: "GCASH" });

    expect([first.localNo, second.localNo]).toEqual([1, 2]);
    expect(first.changeCentavos).toBe(0);
    const payload = (await db.outbox.get(second.id))!.payload;
    expect(JSON.stringify(payload)).not.toMatch(/localNo|orderNo/);
    expect(payload.cashReceivedCentavos).toBeNull();
    expect(payload.changeCentavos).toBeNull();
    expect(payload.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('blocks with "Ran out while ordering" and saves nothing when stock ran out', async () => {
    await addToCart(db, strawberry, strawberry.variants[0]!, [jelly]);
    await db.localMovements.add({
      orderId: "earlier",
      ingredientId: INGREDIENT.jelly,
      qtyDelta: -10,
      reason: "sale",
    });

    const error = await save(10000).catch((e: unknown) => e);

    expect(orderErrorMessage(error)).toBe("Ran out while ordering");
    expect(await db.outbox.count()).toBe(0);
    expect(await db.cart.count()).toBe(1);
  });

  it("rejects cash below total inside the transaction", async () => {
    await addToCart(db, classic, classic.variants[0]!, []);
    await expect(save(1000)).rejects.toThrow(/less than total/);
    expect(await db.outbox.count()).toBe(0);
  });

  it("snapshots prices: a later catalog price change does not alter the cart line", async () => {
    await addToCart(db, classic, classic.variants[0]!, []);
    const repriced = structuredClone(apiCatalog);
    repriced.catalog.products[1]!.variants[0]!.priceCentavos = 9900;
    await storeCatalog(db, repriced);
    expect((await save(3900)).totalCentavos).toBe(3900);
  });
});

describe("catalog client", () => {
  const respond = (status: number, body: unknown = {}) =>
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));

  it("connect rejects short keys without calling the server", async () => {
    const fetchSpy = respond(200, apiCatalog);
    expect(await connect(db, "  short-key  ")).toBe("too-short");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("connect stores the trimmed key on 200 and maps 401 / network errors", async () => {
    respond(401);
    expect(await connect(db, "wrong-key-0123456789")).toBe("rejected");
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await connect(db, "valid-key-0123456789")).toBe("offline");
    expect(await getMeta(db, "appKey")).toBeUndefined();

    const fetchSpy = respond(200, apiCatalog);
    expect(await connect(db, "  valid-key-0123456789 ")).toBe("connected");
    expect(await getMeta(db, "appKey")).toBe("valid-key-0123456789");
    const init = fetchSpy.mock.lastCall![1] as RequestInit;
    expect(init.headers).toEqual({ "x-kiosk-key": "valid-key-0123456789" });
  });

  it("refresh 401 clears the key but keeps the outbox and local movements", async () => {
    await setMeta(db, "appKey", "valid-key-0123456789");
    await addToCart(db, classic, classic.variants[0]!, [nata]);
    await save(5000);
    respond(401);

    expect(await refreshCatalog(db)).toBe("unauthorized");
    expect(await getMeta(db, "appKey")).toBeUndefined();
    expect(await db.outbox.count()).toBe(1);
    expect(await db.localMovements.count()).toBeGreaterThan(0);
  });

  it("refresh sends the cached version, keeps the catalog and replaces stock when unchanged", async () => {
    await setMeta(db, "appKey", "valid-key-0123456789");
    const stock = { ...apiCatalog.stock, [INGREDIENT.nata]: 3 };
    const fetchSpy = respond(200, { version: 1, changed: false, stock });
    expect(await refreshCatalog(db)).toBe("unchanged");
    expect(String(fetchSpy.mock.calls[0]![0])).toContain("version=1");
    expect(await db.products.count()).toBe(2);
    expect((await db.stock.get(INGREDIENT.nata))?.qty).toBe(3);
  });
});
