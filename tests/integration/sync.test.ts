import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogResponseSchema } from "@/lib/sync/catalog";

// API-1 / API-2 against the configured database (seeded catalog). Every order created here is
// deleted in afterAll (movements, add-ons, items, orders), so the ledger and stock return to baseline.
// Catalog rows touched to test deactivation are restored in `finally` with raw SQL (updated_at kept).
if (!process.env.DATABASE_URL && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!process.env.DATABASE_URL)("sync API (Phase 5)", async () => {
  const { db } = await import("@/lib/db");
  const catalogRoute = (await import("@/app/api/v1/sync/catalog/route")).GET;
  const ordersRoute = (await import("@/app/api/v1/sync/orders/route")).POST;
  const KEY = process.env.KIOSK_API_KEY!;

  const created: string[] = [];
  let baseline: number[];
  const counts = () =>
    Promise.all([
      db.order.count(),
      db.orderItem.count(),
      db.orderItemAddon.count(),
      db.stockMovement.count(),
    ]);

  // A seeded medium variant (₱49) with its recipe, and both add-ons.
  let variant: {
    id: string;
    priceCentavos: number;
    recipes: { ingredientId: string; qty: number }[];
  };
  let addons: { id: string; priceCentavos: number; ingredientId: string; qtyPerAddon: number }[];

  beforeAll(async () => {
    baseline = await counts();
    const v = await db.productVariant.findFirstOrThrow({
      where: { isActive: true, size: "M", priceCentavos: 4900, product: { isActive: true } },
      include: { recipes: true },
    });
    variant = {
      id: v.id,
      priceCentavos: v.priceCentavos,
      recipes: v.recipes.map((r) => ({ ingredientId: r.ingredientId, qty: r.qty.toNumber() })),
    };
    addons = (await db.addon.findMany({ where: { isActive: true } })).map((a) => ({
      id: a.id,
      priceCentavos: a.priceCentavos,
      ingredientId: a.ingredientId,
      qtyPerAddon: a.qtyPerAddon.toNumber(),
    }));
  });

  afterAll(async () => {
    const items = await db.orderItem.findMany({
      where: { orderId: { in: created } },
      select: { id: true },
    });
    await db.$transaction([
      db.stockMovement.deleteMany({ where: { orderId: { in: created } } }),
      db.orderItemAddon.deleteMany({ where: { orderItemId: { in: items.map((i) => i.id) } } }),
      db.orderItem.deleteMany({ where: { orderId: { in: created } } }),
      db.order.deleteMany({ where: { id: { in: created } } }),
    ]);
    expect(await counts()).toEqual(baseline);
  });

  const get = (query = "", key: string | null = KEY) =>
    catalogRoute(
      new Request(`http://localhost/api/v1/sync/catalog${query}`, {
        headers: key === null ? {} : { "x-kiosk-key": key },
      }),
    );

  const push = async (body: unknown, key: string | null = KEY) => {
    const res = await ordersRoute(
      new Request("http://localhost/api/v1/sync/orders", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(key === null ? {} : { "x-kiosk-key": key }),
        },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );
    return { status: res.status, json: (await res.json()) as Record<string, unknown> };
  };

  type Opts = {
    qty?: number;
    addonIds?: string[];
    /** Add-on price snapshots; defaults to current prices. null omits the field (Phase 4 payload). */
    addonPrices?: number[] | null;
    total?: number;
    cash?: number | null;
    change?: number | null;
    method?: "CASH" | "GCASH";
    variantId?: string;
  };

  /** Builds an API-1 order; totals are right unless overridden. */
  function makeOrder(o: Opts = {}) {
    const qty = o.qty ?? 1;
    const addonIds = o.addonIds ?? [];
    const current = addonIds.map((id) => addons.find((a) => a.id === id)?.priceCentavos ?? 0);
    const prices = o.addonPrices === undefined ? current : o.addonPrices;
    const addonSum = (prices ?? current).reduce((s, p) => s + p, 0);
    const total = o.total ?? (variant.priceCentavos + addonSum) * qty;
    const method = o.method ?? "CASH";
    const cash = o.cash !== undefined ? o.cash : method === "CASH" ? total : null;
    const id = randomUUID();
    created.push(id);
    return {
      id,
      createdAtClient: new Date().toISOString(),
      paymentMethod: method,
      totalCentavos: total,
      cashReceivedCentavos: cash,
      changeCentavos: o.change !== undefined ? o.change : cash === null ? null : cash - total,
      items: [
        {
          id: randomUUID(),
          variantId: o.variantId ?? variant.id,
          qty,
          unitPriceCentavos: variant.priceCentavos,
          addonIds,
          ...(prices === null ? {} : { addonPricesCentavos: prices }),
        },
      ],
      // Deliberately wrong: the server must ignore client movements and use its recipes.
      movements: [{ ingredientId: variant.recipes[0]!.ingredientId, qtyDelta: -1, reason: "sale" }],
    };
  }

  describe("API-2 GET /api/v1/sync/catalog", () => {
    it("TEST-7: missing or wrong key is 401 INVALID_KIOSK_KEY", async () => {
      for (const key of [null, "", "wrong-key-0123456789", `${KEY}x`, KEY.slice(0, -1)]) {
        const res = await get("", key);
        expect(res.status).toBe(401);
        expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
          "INVALID_KIOSK_KEY",
        );
      }
    });

    it("returns the full active catalog matching the client Zod contract", async () => {
      const res = await get();
      expect(res.status).toBe(200);
      const body = catalogResponseSchema.parse(await res.json());
      if (!body.changed) throw new Error("expected full catalog");
      const variants = body.catalog.products.flatMap((p) => p.variants);
      expect(variants.length).toBe(
        await db.productVariant.count({
          where: { isActive: true, product: { isActive: true, series: { isActive: true } } },
        }),
      );
      expect(body.catalog.recipes.length).toBeGreaterThan(0);
      expect(body.catalog.addons.length).toBe(addons.length);
      expect(Object.keys(body.stock).sort()).toEqual(
        body.catalog.ingredients.map((i) => i.id).sort(),
      );
      expect(body.settings.shopName).toBe("Lelelemon"); // fixed; kept for older kiosk bundles
    });

    it("?version=<current> returns changed:false with a stock snapshot; other versions return the catalog", async () => {
      const { catalogVersion } = await db.settings.findUniqueOrThrow({ where: { id: 1 } });
      const same = catalogResponseSchema.parse(
        await (await get(`?version=${catalogVersion}`)).json(),
      );
      expect(same.changed).toBe(false);
      expect(Object.keys(same.stock).length).toBeGreaterThan(0);
      const other = catalogResponseSchema.parse(
        await (await get(`?version=${catalogVersion + 1000}`)).json(),
      );
      expect(other.changed).toBe(true);
    });

    it("excludes an inactive variant, and API-1 rejects it as UNKNOWN_REFERENCE", async () => {
      const target = await db.productVariant.findFirstOrThrow({
        where: { isActive: true, size: "L" },
      });
      await db.$executeRaw`UPDATE "product_variants" SET "is_active" = false WHERE "id" = ${target.id}::uuid`;
      try {
        const body = catalogResponseSchema.parse(await (await get()).json());
        if (!body.changed) throw new Error("expected full catalog");
        const ids = body.catalog.products.flatMap((p) => p.variants.map((v) => v.id));
        expect(ids).not.toContain(target.id);
        expect(body.catalog.recipes.some((r) => r.variantId === target.id)).toBe(false);

        const order = makeOrder({ variantId: target.id });
        const { json } = await push({ orders: [order] });
        expect(json.rejected).toEqual([
          expect.objectContaining({ id: order.id, code: "UNKNOWN_REFERENCE" }),
        ]);
      } finally {
        await db.$executeRaw`UPDATE "product_variants" SET "is_active" = true WHERE "id" = ${target.id}::uuid`;
      }
    });
  });

  describe("API-1 POST /api/v1/sync/orders", () => {
    it("TEST-7: missing or wrong key is 401 and writes nothing", async () => {
      const before = await counts();
      for (const key of [null, "wrong-key-0123456789"]) {
        const { status } = await push({ orders: [makeOrder()] }, key);
        expect(status).toBe(401);
      }
      expect(await counts()).toEqual(before);
    });

    it("malformed batches are 400 VALIDATION_ERROR", async () => {
      for (const body of ["not json", {}, { orders: [] }, { orders: "x" }]) {
        const { status, json } = await push(body);
        expect(status).toBe(400);
        expect((json.error as { code: string }).code).toBe("VALIDATION_ERROR");
      }
    });

    it("stores the order with a server order_no, ignores client numbers, and writes recipe + add-on movements", async () => {
      const order = {
        ...makeOrder({ qty: 2, addonIds: addons.map((a) => a.id) }),
        localNo: 7,
        orderNo: 987654321,
      };
      const { status, json } = await push({ orders: [order] });
      expect(status).toBe(200);
      expect(json).toEqual({ accepted: [order.id], duplicates: [], rejected: [] });

      const stored = await db.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { items: { include: { addons: true } }, stockMovements: true },
      });
      expect(stored.orderNo).not.toBe(987654321n);
      expect(stored.orderNo).toBeGreaterThan(0n);
      expect(stored.totalCentavos).toBe(
        (4900 + addons.reduce((s, a) => s + a.priceCentavos, 0)) * 2,
      );
      expect(stored.items[0]!.addons).toHaveLength(addons.length);

      const expected = new Map<string, number>();
      for (const r of variant.recipes)
        expected.set(r.ingredientId, (expected.get(r.ingredientId) ?? 0) - r.qty * 2);
      for (const a of addons)
        expected.set(a.ingredientId, (expected.get(a.ingredientId) ?? 0) - a.qtyPerAddon * 2);
      const actual = new Map(
        stored.stockMovements.map((m) => [m.ingredientId, m.qtyDelta.toNumber()]),
      );
      expect(actual).toEqual(expected);
      expect(stored.stockMovements.every((m) => m.reason === "sale")).toBe(true);
    });

    it("assigns increasing order_no to later orders", async () => {
      const a = makeOrder();
      const b = makeOrder();
      await push({ orders: [a, b] });
      const [ra, rb] = await Promise.all(
        [a, b].map((o) => db.order.findUniqueOrThrow({ where: { id: o.id } })),
      );
      expect(rb!.orderNo).toBeGreaterThan(ra!.orderNo);
    });

    it("TEST-1: replaying a batch returns duplicates and creates no rows", async () => {
      const batch = { orders: [makeOrder({ addonIds: [addons[0]!.id] }), makeOrder()] };
      expect((await push(batch)).json.accepted).toHaveLength(2);
      const before = await counts();
      const { json } = await push(batch);
      expect(json).toEqual({
        accepted: [],
        duplicates: batch.orders.map((o) => o.id),
        rejected: [],
      });
      expect(await counts()).toEqual(before);
    });

    it("FAIL-1: concurrent pushes of the same order store it and its movements once", async () => {
      const order = makeOrder({ addonIds: [addons[1]!.id] });
      const results = await Promise.all([1, 2, 3].map(() => push({ orders: [order] })));
      const accepted = results.flatMap((r) => r.json.accepted as string[]);
      const duplicates = results.flatMap((r) => r.json.duplicates as string[]);
      expect(results.every((r) => r.status === 200)).toBe(true);
      expect(accepted).toEqual([order.id]);
      expect(duplicates).toEqual([order.id, order.id]);
      expect(await db.order.count({ where: { id: order.id } })).toBe(1);
      expect(await db.stockMovement.count({ where: { orderId: order.id } })).toBe(
        variant.recipes.length + 1,
      );
    });

    it("TEST-17: total mismatch and bad cash are rejected with nothing stored; valid cash stores change", async () => {
      const mismatch = makeOrder({ qty: 2, total: 9000, cash: 9000 });
      const short = makeOrder({ qty: 2, cash: 4900, change: 0 });
      const badChange = makeOrder({ qty: 2, cash: 10000, change: 100 });
      const gcashWithCash = makeOrder({ method: "GCASH", cash: 5000, change: 100 });
      const good = makeOrder({ qty: 2, cash: 10000 });
      const before = await counts();

      const { json } = await push({ orders: [mismatch, short, badChange, gcashWithCash, good] });

      expect(json.accepted).toEqual([good.id]);
      expect(json.rejected).toEqual([
        expect.objectContaining({ id: mismatch.id, code: "TOTAL_MISMATCH" }),
        expect.objectContaining({ id: short.id, code: "INVALID_CASH" }),
        expect.objectContaining({ id: badChange.id, code: "INVALID_CASH" }),
        expect.objectContaining({ id: gcashWithCash.id, code: "INVALID_CASH" }),
      ]);
      const after = await counts();
      expect(after[0] - before[0]).toBe(1);
      const stored = await db.order.findUniqueOrThrow({ where: { id: good.id } });
      expect([stored.totalCentavos, stored.cashReceivedCentavos, stored.changeCentavos]).toEqual([
        9800, 10000, 200,
      ]);
    });

    it("FR-20: an add-on price snapshot older than the DB price is accepted, stored and drives stock", async () => {
      const addon = addons[0]!;
      const oldPrice = addon.priceCentavos + 500; // price at sale time, edited on the server since
      const order = makeOrder({ qty: 2, addonIds: [addon.id], addonPrices: [oldPrice] });
      expect(order.totalCentavos).toBe((variant.priceCentavos + oldPrice) * 2);

      const { json } = await push({ orders: [order] });
      expect(json).toEqual({ accepted: [order.id], duplicates: [], rejected: [] });

      const stored = await db.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { items: { include: { addons: true } }, stockMovements: true },
      });
      expect(stored.totalCentavos).toBe(order.totalCentavos);
      expect(stored.items[0]!.addons.map((a) => a.priceCentavos)).toEqual([oldPrice]);
      const addonMove = stored.stockMovements.find((m) => m.ingredientId === addon.ingredientId);
      const recipeQty = variant.recipes
        .filter((r) => r.ingredientId === addon.ingredientId)
        .reduce((s, r) => s + r.qty, 0);
      expect(addonMove?.qtyDelta.toNumber()).toBe(-(recipeQty + addon.qtyPerAddon) * 2);
      expect(stored.stockMovements).toHaveLength(
        new Set([...variant.recipes.map((r) => r.ingredientId), addon.ingredientId]).size,
      );
    });

    it("add-on snapshots: tampered totals, bad prices and mismatched lengths are rejected; Phase 4 payloads use server prices", async () => {
      const addon = addons[0]!;
      const snap = addon.priceCentavos + 500;
      const tampered = makeOrder({
        addonIds: [addon.id],
        addonPrices: [snap],
        total: variant.priceCentavos + snap - 1,
      });
      const negative = makeOrder({ addonIds: [addon.id], addonPrices: [-1] });
      const fractional = makeOrder({ addonIds: [addon.id], addonPrices: [10.5] });
      const mismatched = makeOrder({ addonIds: [addon.id], addonPrices: [snap, snap] });
      const legacy = makeOrder({ addonIds: [addon.id], addonPrices: null });
      const { json } = await push({
        orders: [tampered, negative, fractional, mismatched, legacy],
      });
      expect(json.accepted).toEqual([legacy.id]);
      expect(json.rejected).toEqual([
        expect.objectContaining({ id: tampered.id, code: "TOTAL_MISMATCH" }),
        expect.objectContaining({ id: negative.id, code: "VALIDATION_ERROR" }),
        expect.objectContaining({ id: fractional.id, code: "VALIDATION_ERROR" }),
        expect.objectContaining({ id: mismatched.id, code: "VALIDATION_ERROR" }),
      ]);
      const stored = await db.orderItemAddon.findMany({
        where: { orderItem: { orderId: legacy.id } },
      });
      expect(stored.map((a) => a.priceCentavos)).toEqual([addon.priceCentavos]);
    });

    it("FAIL-10: unknown references and malformed orders are rejected alone; the rest of the batch is accepted", async () => {
      const unknown = makeOrder({ variantId: randomUUID() });
      const unknownAddon = makeOrder({ addonIds: [randomUUID()] });
      const good = makeOrder({ method: "GCASH" });
      const malformed = { id: randomUUID(), totalCentavos: -1 };
      const { status, json } = await push({ orders: [unknown, malformed, unknownAddon, good] });
      expect(status).toBe(200);
      expect(json.accepted).toEqual([good.id]);
      expect(json.rejected).toEqual([
        expect.objectContaining({ id: unknown.id, code: "UNKNOWN_REFERENCE" }),
        expect.objectContaining({ id: malformed.id, code: "VALIDATION_ERROR" }),
        expect.objectContaining({ id: unknownAddon.id, code: "UNKNOWN_REFERENCE" }),
      ]);
      expect(
        await db.order.count({
          where: { id: { in: [unknown.id, unknownAddon.id, malformed.id] } },
        }),
      ).toBe(0);
    });

    it("records a sale even when it takes server stock below zero (the drink was already sold)", async () => {
      const ingredientId = variant.recipes[0]!.ingredientId;
      const sum = async () =>
        (
          await db.stockMovement.aggregate({ where: { ingredientId }, _sum: { qtyDelta: true } })
        )._sum.qtyDelta?.toNumber() ?? 0;
      // Stock on the target DB varies, so sell 100-drink orders until it goes below zero.
      let stock = await sum();
      for (let i = 0; i < 20 && stock >= 0; i++) {
        const huge = makeOrder({ qty: 100 });
        expect((await push({ orders: [huge] })).json.accepted).toEqual([huge.id]);
        const after = await sum();
        expect(after).toBeLessThan(stock);
        stock = after;
      }
      expect(stock).toBeLessThan(0);
    });
  });
});
