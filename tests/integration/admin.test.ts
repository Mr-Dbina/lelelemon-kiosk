import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Phase 6 admin APIs (API-5..11, 13, 14) against the configured database. Uses throwaway authtest-*
// users, never the seeded admin. afterAll deletes every order, item, add-on row and movement made
// here, restores touched prices and the settings row (raw SQL, so updated_at is kept) and checks the
// row counts are back to baseline.
if (!process.env.DATABASE_URL && existsSync(".env.local")) process.loadEnvFile(".env.local");

// Several tests make 10+ sequential Neon round trips; the 5 s default is too tight over the network.
describe.skipIf(!process.env.DATABASE_URL)("admin API (Phase 6)", { timeout: 30_000 }, async () => {
  const { db } = await import("@/lib/db");
  const { hashPassword } = await import("@/lib/auth");
  const { SESSION_COOKIE, signSession } = await import("@/lib/auth-token");
  const { logger } = await import("@/lib/logger");
  const { addDays, manilaStart, toManilaDate } = await import("@/lib/admin/dates");
  const routes = {
    dashboard: await import("@/app/api/v1/admin/dashboard/route"),
    restock: await import("@/app/api/v1/admin/restock/route"),
    inventory: await import("@/app/api/v1/admin/inventory/route"),
    movements: await import("@/app/api/v1/admin/inventory/movements/route"),
    prices: await import("@/app/api/v1/admin/prices/route"),
    settings: await import("@/app/api/v1/admin/settings/route"),
    qr: await import("@/app/api/v1/admin/settings/qr/route"),
    orders: await import("@/app/api/v1/admin/orders/route"),
    void: await import("@/app/api/v1/admin/orders/[id]/void/route"),
    products: await import("@/app/api/v1/admin/products/route"),
    product: await import("@/app/api/v1/admin/products/[id]/route"),
    productImage: await import("@/app/api/v1/admin/products/[id]/image/route"),
    ingredient: await import("@/app/api/v1/admin/inventory/[id]/route"),
  };
  const catalogRoute = (await import("@/app/api/v1/sync/catalog/route")).GET;
  const ordersRoute = (await import("@/app/api/v1/sync/orders/route")).POST;
  const KEY = process.env.KIOSK_API_KEY!;

  const tag = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const orderIds: string[] = [];
  let token = "";
  let forcedToken = "";
  let baseline: number[];
  const counts = () =>
    Promise.all([
      db.order.count(),
      db.orderItem.count(),
      db.orderItemAddon.count(),
      db.stockMovement.count(),
    ]);

  type Row = { price_centavos: number; updated_at: Date };
  type SettingsRow = {
    gcash_qr: Uint8Array | null;
    gcash_qr_mime: string | null;
    catalog_version: number;
    updated_at: Date;
  };
  let settingsBefore: SettingsRow;
  const variantsBefore = new Map<string, Row>();
  const addonsBefore = new Map<string, Row>();

  let variant: {
    id: string;
    name: string;
    size: string;
    priceCentavos: number;
    recipe: Map<string, number>;
  };
  let addon: { id: string; priceCentavos: number; ingredientId: string };

  async function makeUser(name: string, mustChangePassword: boolean) {
    const user = await db.user.create({
      data: {
        username: `authtest-${name}-${tag}`,
        passwordHash: await hashPassword("correct-horse-1"),
        mustChangePassword,
      },
    });
    userIds.push(user.id);
    return signSession({ sub: user.id, sv: user.sessionVersion, mcp: mustChangePassword });
  }

  beforeAll(async () => {
    baseline = await counts();
    settingsBefore = (
      await db.$queryRaw<SettingsRow[]>`
        SELECT gcash_qr, gcash_qr_mime, catalog_version, updated_at FROM settings WHERE id = 1`
    )[0]!;
    for (const r of await db.$queryRaw<
      (Row & { id: string })[]
    >`SELECT id, price_centavos, updated_at FROM product_variants`)
      variantsBefore.set(r.id, r);
    for (const r of await db.$queryRaw<
      (Row & { id: string })[]
    >`SELECT id, price_centavos, updated_at FROM addons`)
      addonsBefore.set(r.id, r);

    const v = await db.productVariant.findFirstOrThrow({
      where: { isActive: true, size: "M", product: { isActive: true, series: { isActive: true } } },
      include: { recipes: true, product: true },
      orderBy: { id: "asc" },
    });
    variant = {
      id: v.id,
      name: v.product.name,
      size: v.size,
      priceCentavos: v.priceCentavos,
      recipe: new Map(v.recipes.map((r) => [r.ingredientId, r.qty.toNumber()])),
    };
    const a = await db.addon.findFirstOrThrow({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
    });
    addon = { id: a.id, priceCentavos: a.priceCentavos, ingredientId: a.ingredientId };

    token = await makeUser("admin", false);
    forcedToken = await makeUser("forced", true);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    const items = await db.orderItem.findMany({
      where: { orderId: { in: orderIds } },
      select: { id: true },
    });
    await db.$transaction([
      db.stockMovement.deleteMany({
        where: { OR: [{ orderId: { in: orderIds } }, { userId: { in: userIds } }] },
      }),
      db.orderItemAddon.deleteMany({ where: { orderItemId: { in: items.map((i) => i.id) } } }),
      db.orderItem.deleteMany({ where: { orderId: { in: orderIds } } }),
      db.order.deleteMany({ where: { id: { in: orderIds } } }),
      db.user.deleteMany({ where: { id: { in: userIds } } }),
    ]);
    for (const [id, r] of variantsBefore)
      await db.$executeRaw`UPDATE product_variants SET price_centavos = ${r.price_centavos}, updated_at = ${r.updated_at}
        WHERE id = ${id}::uuid AND (price_centavos <> ${r.price_centavos} OR updated_at <> ${r.updated_at})`;
    for (const [id, r] of addonsBefore)
      await db.$executeRaw`UPDATE addons SET price_centavos = ${r.price_centavos}, updated_at = ${r.updated_at}
        WHERE id = ${id}::uuid AND (price_centavos <> ${r.price_centavos} OR updated_at <> ${r.updated_at})`;
    const s = settingsBefore;
    await db.$executeRaw`UPDATE settings SET gcash_qr = ${s.gcash_qr},
      gcash_qr_mime = ${s.gcash_qr_mime}, catalog_version = ${s.catalog_version}, updated_at = ${s.updated_at} WHERE id = 1`;

    expect(await counts()).toEqual(baseline);
    expect(await db.user.count({ where: { username: { startsWith: "authtest-" } } })).toBe(0);
    await db.$disconnect();
  });

  // --- helpers ---

  function req(
    url: string,
    init: {
      method?: string;
      body?: unknown;
      cookie?: string | null;
      headers?: Record<string, string>;
    } = {},
  ) {
    const cookie = init.cookie === undefined ? token : init.cookie;
    const headers: Record<string, string> = {
      ...init.headers,
      ...(cookie ? { cookie: `${SESSION_COOKIE}=${cookie}` } : {}),
    };
    let body: BodyInit | undefined;
    if (init.body instanceof FormData) body = init.body;
    else if (init.body !== undefined) {
      headers["content-type"] = "application/json";
      body = typeof init.body === "string" ? init.body : JSON.stringify(init.body);
    }
    return new NextRequest(`http://localhost${url}`, {
      method: init.method ?? "GET",
      headers,
      body,
    });
  }

  async function call(
    handler: (r: NextRequest, ctx: never) => Promise<Response> | Response,
    url: string,
    init: Parameters<typeof req>[1] & { params?: Record<string, string> } = {},
  ) {
    const ctx = { params: Promise.resolve(init.params ?? {}) } as never;
    const res = await handler(req(url, init), ctx);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, json: (await res.json()) as any };
  }

  const dashboard = async (range = "7d") =>
    (await call(routes.dashboard.GET, `/api/v1/admin/dashboard?range=${range}`)).json.data;
  const stockOf = async (ingredientId: string) =>
    (await call(routes.inventory.GET, "/api/v1/admin/inventory")).json.data.find(
      (i: { id: string }) => i.id === ingredientId,
    ).stock as number;
  const catalog = async () =>
    (await catalogRoute(
      new Request("http://localhost/api/v1/sync/catalog", { headers: { "x-kiosk-key": KEY } }),
    ).then((r) => r.json())) as {
      version: number;
      catalog: {
        products: { variants: { id: string; priceCentavos: number }[] }[];
        addons: { id: string; priceCentavos: number }[];
      };
      settings: { gcashQr: string | null; shopName?: string };
    };

  /** Pushes one GCash order through API-1 with the given price snapshots. */
  async function pushOrder(o: { at?: Date; unitPrice?: number; addonPrices?: number[] } = {}) {
    const unitPrice = o.unitPrice ?? variant.priceCentavos;
    const addonPrices = o.addonPrices ?? [];
    const id = randomUUID();
    orderIds.push(id);
    const order = {
      id,
      createdAtClient: (o.at ?? new Date()).toISOString(),
      paymentMethod: "GCASH",
      totalCentavos: unitPrice + addonPrices.reduce((s, p) => s + p, 0),
      cashReceivedCentavos: null,
      changeCentavos: null,
      items: [
        {
          id: randomUUID(),
          variantId: variant.id,
          qty: 1,
          unitPriceCentavos: unitPrice,
          addonIds: addonPrices.length ? [addon.id] : [],
          ...(addonPrices.length ? { addonPricesCentavos: addonPrices } : {}),
        },
      ],
      movements: [],
    };
    const res = await ordersRoute(
      new Request("http://localhost/api/v1/sync/orders", {
        method: "POST",
        headers: { "content-type": "application/json", "x-kiosk-key": KEY },
        body: JSON.stringify({ orders: [order] }),
      }),
    );
    expect(await res.json()).toEqual({ accepted: [id], duplicates: [], rejected: [] });
    return order;
  }

  // 1x1 PNG
  const PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  const upload = (bytes: Uint8Array, type: string, name: string) => {
    const form = new FormData();
    form.append("file", new File([Buffer.from(bytes)], name, { type }));
    return call(routes.qr.POST, "/api/v1/admin/settings/qr", { method: "POST", body: form });
  };
  const version = async () =>
    (await db.settings.findUniqueOrThrow({ where: { id: 1 } })).catalogVersion;

  // --- tests ---

  it("SEC-8: every admin handler is 401 signed out and 403 while a password change is pending", async () => {
    const id = randomUUID();
    const cases: [(r: NextRequest, c: never) => Promise<Response>, string, string][] = [
      [routes.dashboard.GET, "GET", "/api/v1/admin/dashboard"],
      [routes.restock.GET, "GET", "/api/v1/admin/restock"],
      [routes.inventory.GET, "GET", "/api/v1/admin/inventory"],
      [routes.movements.GET, "GET", "/api/v1/admin/inventory/movements"],
      [routes.movements.POST, "POST", "/api/v1/admin/inventory/movements"],
      [routes.prices.GET, "GET", "/api/v1/admin/prices"],
      [routes.prices.PATCH, "PATCH", "/api/v1/admin/prices"],
      [routes.settings.GET, "GET", "/api/v1/admin/settings"],
      [routes.qr.POST, "POST", "/api/v1/admin/settings/qr"],
      [routes.qr.DELETE, "DELETE", "/api/v1/admin/settings/qr"],
      [routes.orders.GET, "GET", "/api/v1/admin/orders"],
      [routes.void.POST, "POST", `/api/v1/admin/orders/${id}/void`],
      [routes.inventory.POST, "POST", "/api/v1/admin/inventory"],
      [routes.ingredient.PATCH, "PATCH", `/api/v1/admin/inventory/${id}`],
      [routes.ingredient.DELETE, "DELETE", `/api/v1/admin/inventory/${id}`],
      [routes.products.GET, "GET", "/api/v1/admin/products"],
      [routes.products.POST, "POST", "/api/v1/admin/products"],
      [routes.product.PATCH, "PATCH", `/api/v1/admin/products/${id}`],
      [routes.product.DELETE, "DELETE", `/api/v1/admin/products/${id}`],
      [routes.productImage.POST, "POST", `/api/v1/admin/products/${id}/image`],
      [routes.productImage.DELETE, "DELETE", `/api/v1/admin/products/${id}/image`],
    ];
    const before = await version();
    for (const [handler, method, url] of cases) {
      const body = method === "GET" ? undefined : {};
      const anon = await call(handler, url, { method, body, cookie: null, params: { id } });
      expect(anon, url).toEqual({
        status: 401,
        json: {
          success: false,
          data: null,
          error: { code: "UNAUTHORIZED", message: expect.any(String), details: [] },
        },
      });
      const forced = await call(handler, url, {
        method,
        body,
        cookie: forcedToken,
        params: { id },
      });
      expect(forced.status, url).toBe(403);
      expect(forced.json.error.code).toBe("PASSWORD_CHANGE_REQUIRED");
    }
    expect(await version()).toBe(before);
  });

  it("SEC-7: mutating admin handlers 403 a cross-origin request; same-origin and signed-out keep their answers", async () => {
    const account = await import("@/app/api/v1/admin/account/route");
    const id = randomUUID();
    const cases: [(r: NextRequest, c: never) => Promise<Response>, string, string][] = [
      [routes.movements.POST, "POST", "/api/v1/admin/inventory/movements"],
      [routes.prices.PATCH, "PATCH", "/api/v1/admin/prices"],
      [routes.qr.POST, "POST", "/api/v1/admin/settings/qr"],
      [routes.qr.DELETE, "DELETE", "/api/v1/admin/settings/qr"],
      [routes.void.POST, "POST", `/api/v1/admin/orders/${id}/void`],
      [account.POST, "POST", "/api/v1/admin/account"],
    ];
    const evil = { origin: "https://evil.example" };
    const before = await version();
    for (const [handler, method, url] of cases) {
      const blocked = await call(handler, url, { method, body: {}, headers: evil, params: { id } });
      expect(blocked, url).toEqual({
        status: 403,
        json: {
          success: false,
          data: null,
          error: { code: "FORBIDDEN_ORIGIN", message: expect.any(String), details: [] },
        },
      });
      const site = await call(handler, url, {
        method,
        body: {},
        headers: { "sec-fetch-site": "cross-site" },
        params: { id },
      });
      expect(site.status, url).toBe(403);
      // Auth runs first, so signed-out is still 401 whatever the Origin.
      const anon = await call(handler, url, { method, body: {}, cookie: null, headers: evil });
      expect(anon.status, url).toBe(401);
    }
    // Same origin passes the check and reaches validation.
    const same = await call(routes.prices.PATCH, "/api/v1/admin/prices", {
      method: "PATCH",
      body: {},
      headers: { origin: "http://localhost", "sec-fetch-site": "same-origin" },
    });
    expect(same.status).toBe(400);
    expect(same.json.error.code).toBe("VALIDATION_ERROR");
    // GET is never origin-checked.
    const read = await call(routes.prices.GET, "/api/v1/admin/prices", { headers: evil });
    expect(read.status).toBe(200);
    expect(await version()).toBe(before);
  });

  it("API-5: dashboard is zero-filled with no NaN, and rejects unknown ranges", async () => {
    const d = await dashboard("30d");
    expect(d.series).toHaveLength(30);
    expect(d.series.at(-1).date).toBe(toManilaDate(new Date()));
    expect(Number.isFinite(d.avgOrderCentavos)).toBe(true);
    if (baseline[0] === 0) {
      expect(d).toMatchObject({
        salesTodayCentavos: 0,
        ordersToday: 0,
        avgOrderCentavos: 0,
        topDrinks: [],
        lastSyncedAt: null,
      });
      expect(d.series.every((p: { totalCentavos: number }) => p.totalCentavos === 0)).toBe(true);
    }
    expect(d.restockTop.length).toBeLessThanOrEqual(5);
    expect((await call(routes.dashboard.GET, "/api/v1/admin/dashboard?range=90d")).status).toBe(
      400,
    );
  });

  it("TEST-8 / FAIL-9: Manila midnight grouping; voided orders leave every total", async () => {
    const today = toManilaDate(new Date());
    const yesterday = addDays(today, -1);
    const before = await dashboard();
    const day = (d: typeof before, date: string) =>
      d.series.find((p: { date: string }) => p.date === date);

    const justAfter = await pushOrder({ at: new Date(manilaStart(today).getTime() + 60_000) });
    const justBefore = await pushOrder({ at: new Date(manilaStart(today).getTime() - 60_000) });
    const voided = await pushOrder();
    const mid = await dashboard();
    expect(mid.salesTodayCentavos - before.salesTodayCentavos).toBe(
      justAfter.totalCentavos + voided.totalCentavos,
    );
    expect(day(mid, yesterday).totalCentavos - day(before, yesterday).totalCentavos).toBe(
      justBefore.totalCentavos,
    );
    expect(mid.lastSyncedAt).not.toBeNull();
    expect(mid.topDrinks).toContainEqual({
      name: variant.name,
      size: variant.size,
      qty: expect.any(Number),
    });

    const v = await call(routes.void.POST, `/api/v1/admin/orders/${voided.id}/void`, {
      method: "POST",
      body: { reason: "test" },
      params: { id: voided.id },
    });
    expect(v.status).toBe(200);
    const after = await dashboard();
    expect(after.salesTodayCentavos - before.salesTodayCentavos).toBe(justAfter.totalCentavos);
    expect(after.ordersToday - before.ordersToday).toBe(1);
    expect(after.avgOrderCentavos).toBe(Math.round(after.salesTodayCentavos / after.ordersToday));
  });

  it("TEST-3: void reverses sale movements exactly once; second void 409, unknown 404", async () => {
    const [ingredientId, perDrink] = [...variant.recipe][0]!;
    const start = await stockOf(ingredientId);
    const order = await pushOrder();
    expect(await stockOf(ingredientId)).toBeCloseTo(start - perDrink, 3);

    const voidIt = (id: string, body: unknown = { reason: "Wrong drink" }) =>
      call(routes.void.POST, `/api/v1/admin/orders/${id}/void`, {
        method: "POST",
        body,
        params: { id },
      });
    expect((await voidIt(order.id, { reason: "  " })).status).toBe(400);
    const first = await voidIt(order.id);
    expect(first).toMatchObject({
      status: 200,
      json: { success: true, data: { id: order.id, status: "VOIDED" } },
    });
    expect(await stockOf(ingredientId)).toBeCloseTo(start, 3);

    const again = await Promise.all([voidIt(order.id), voidIt(order.id)]);
    expect(again.map((r) => r.status)).toEqual([409, 409]);
    expect(again[0]!.json.error.code).toBe("ALREADY_VOIDED");
    expect(await stockOf(ingredientId)).toBeCloseTo(start, 3);

    const stored = await db.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { stockMovements: true },
    });
    expect(stored).toMatchObject({ status: "VOIDED", voidReason: "Wrong drink" });
    const sales = stored.stockMovements.filter((m) => m.reason === "sale");
    const voids = stored.stockMovements.filter((m) => m.reason === "void");
    expect(voids).toHaveLength(sales.length);
    for (const s of sales)
      expect(voids.find((m) => m.ingredientId === s.ingredientId)?.qtyDelta.toNumber()).toBe(
        -s.qtyDelta.toNumber(),
      );
    expect(voids.every((m) => m.userId === userIds[0])).toBe(true);

    const missing = randomUUID();
    expect((await voidIt(missing)).status).toBe(404);
    expect((await voidIt("not-a-uuid")).status).toBe(404);
  });

  it("TEST-14: stock in and adjustment write one authored ledger row; bad amounts and unknown ids are refused", async () => {
    const [ingredientId] = [...variant.recipe][0]!;
    const start = await stockOf(ingredientId);
    const post = (body: unknown) =>
      call(routes.movements.POST, "/api/v1/admin/inventory/movements", { method: "POST", body });
    const movesBefore = await db.stockMovement.count();

    for (const bad of [
      { ingredientId, qtyDelta: 0, reason: "stock_in" },
      { ingredientId, qtyDelta: -5, reason: "stock_in" },
      { ingredientId, qtyDelta: 0, reason: "adjustment" },
      { ingredientId, qtyDelta: 5, reason: "sale" },
      { ingredientId, qtyDelta: 1e9, reason: "stock_in" },
    ]) {
      const r = await post(bad);
      expect(r.status).toBe(400);
      expect(r.json.error.code).toBe("VALIDATION_ERROR");
    }
    expect(
      (await post({ ingredientId: randomUUID(), qtyDelta: 5, reason: "stock_in" })).status,
    ).toBe(404);
    expect(await db.stockMovement.count()).toBe(movesBefore);

    const added = await post({
      ingredientId,
      qtyDelta: 5000,
      reason: "stock_in",
      note: "Delivery",
    });
    expect(added.status).toBe(201);
    expect(added.json.data.stock).toBeCloseTo(start + 5000, 3);
    const fixed = await post({
      ingredientId,
      qtyDelta: -12,
      reason: "adjustment",
      note: "Spill",
    });
    expect(fixed.json.data.stock).toBeCloseTo(start + 4988, 3);
    expect(await stockOf(ingredientId)).toBeCloseTo(start + 4988, 3);

    const log = await call(
      routes.movements.GET,
      "/api/v1/admin/inventory/movements?reason=adjustment",
    );
    expect(log.json.data.movements[0]).toMatchObject({
      id: fixed.json.data.movement.id,
      ingredientId,
      qtyDelta: -12,
      reason: "adjustment",
      note: "Spill",
      user: `authtest-admin-${tag}`,
      orderNo: null,
    });
    expect(
      log.json.data.movements.every((m: { reason: string }) => m.reason === "adjustment"),
    ).toBe(true);
    const sales = await call(routes.movements.GET, "/api/v1/admin/inventory/movements?reason=sale");
    expect(sales.json.data.movements[0].orderNo).toEqual(expect.any(Number));
    expect(
      (await call(routes.movements.GET, "/api/v1/admin/inventory/movements?reason=x")).status,
    ).toBe(400);

    const restock = (await call(routes.restock.GET, "/api/v1/admin/restock")).json.data;
    const row = restock.find((r: { ingredientId: string }) => r.ingredientId === ingredientId);
    expect(row.avgDailyUse).toBeGreaterThan(0);
    expect(row.daysRemaining).toBeGreaterThan(0);
    const ranks = restock.map((r: { stock: number; daysRemaining: number | null }) =>
      r.stock <= 0 ? 0 : r.daysRemaining === null ? 2 : 1,
    );
    expect(ranks).toEqual([...ranks].sort());
  });

  it("FLOW-5 / TEST-10: price edit bumps the version, reaches API-2, and never changes a stored order", async () => {
    const sold = await pushOrder();
    const v0 = await version();
    const prices = (await call(routes.prices.GET, "/api/v1/admin/prices")).json.data;
    expect(prices.version).toBe(v0);
    expect(prices.addons.length).toBeGreaterThan(0);

    for (const bad of [
      { variants: [{ id: variant.id, priceCentavos: -1 }] },
      { variants: [{ id: variant.id, priceCentavos: 49.5 }] },
      { variants: [{ id: variant.id, priceCentavos: 10_000_001 }] },
      { variants: [] },
      {
        variants: [
          { id: variant.id, priceCentavos: 1 },
          { id: variant.id, priceCentavos: 2 },
        ],
      },
      { variants: [{ id: randomUUID(), priceCentavos: 100 }] },
    ]) {
      const r = await call(routes.prices.PATCH, "/api/v1/admin/prices", {
        method: "PATCH",
        body: bad,
      });
      expect(r.status).toBe(400);
      expect(r.json.error.code).toBe("VALIDATION_ERROR");
    }
    expect(await version()).toBe(v0);

    const newPrice = variant.priceCentavos + 1600;
    const saved = await call(routes.prices.PATCH, "/api/v1/admin/prices", {
      method: "PATCH",
      body: { variants: [{ id: variant.id, priceCentavos: newPrice }] },
    });
    expect(saved).toEqual({
      status: 200,
      json: { success: true, data: { version: v0 + 1 }, error: null },
    });

    const api2 = await catalog();
    expect(api2.version).toBe(v0 + 1);
    const pulled = api2.catalog.products
      .flatMap((p) => p.variants)
      .find((x) => x.id === variant.id);
    expect(pulled?.priceCentavos).toBe(newPrice);

    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: sold.id } });
    expect(item.unitPriceCentavos).toBe(variant.priceCentavos);
    const list = (
      await call(routes.orders.GET, `/api/v1/admin/orders?date=${toManilaDate(new Date())}`)
    ).json.data;
    const row = list.orders.find((o: { id: string }) => o.id === sold.id);
    expect(row.items[0].unitPriceCentavos).toBe(variant.priceCentavos);
    expect(row.totalCentavos).toBe(sold.totalCentavos);
  });

  it("Phase 5 carry-over: an offline order with the old add-on price syncs after an admin add-on price edit", async () => {
    const warn = vi.spyOn(logger, "warn");
    const oldPrice = addon.priceCentavos; // ₱10.00 in the seed
    const saved = await call(routes.prices.PATCH, "/api/v1/admin/prices", {
      method: "PATCH",
      body: { addons: [{ id: addon.id, priceCentavos: oldPrice + 500 }] },
    });
    expect(saved.status).toBe(200);
    expect((await catalog()).catalog.addons.find((a) => a.id === addon.id)?.priceCentavos).toBe(
      oldPrice + 500,
    );

    // Queued while offline, before the kiosk saw the new price.
    const order = await pushOrder({ addonPrices: [oldPrice] });
    const stored = await db.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { items: { include: { addons: true } } },
    });
    expect(stored.totalCentavos).toBe(variant.priceCentavos + oldPrice);
    expect(stored.items[0]!.addons[0]!.priceCentavos).toBe(oldPrice);
    expect(warn).toHaveBeenCalledWith(
      "sync price snapshot differs",
      expect.objectContaining({ route: expect.any(String) }),
    );
    warn.mockRestore();
  });

  it("API-13: orders filter by Manila date and status, paginate, and validate filters", async () => {
    const today = toManilaDate(new Date());
    const voided = await call(
      routes.orders.GET,
      `/api/v1/admin/orders?date=${today}&status=VOIDED`,
    );
    expect(voided.json.data.orders.length).toBeGreaterThan(0);
    expect(voided.json.data.orders.every((o: { status: string }) => o.status === "VOIDED")).toBe(
      true,
    );
    expect(voided.json.data.orders[0].voidReason).toBeTruthy();

    const yesterday = await call(
      routes.orders.GET,
      `/api/v1/admin/orders?date=${addDays(today, -1)}`,
    );
    expect(yesterday.json.data.orders.some((o: { id: string }) => orderIds.includes(o.id))).toBe(
      true,
    );

    const page = await call(routes.orders.GET, `/api/v1/admin/orders?date=${today}&limit=1&page=2`);
    expect(page.json.data).toMatchObject({ page: 2, limit: 1 });
    expect(page.json.data.orders).toHaveLength(1);
    expect(page.json.data.total).toBeGreaterThan(1);

    for (const q of ["limit=201", "date=20-12-2026", "status=OPEN", "page=0"])
      expect((await call(routes.orders.GET, `/api/v1/admin/orders?${q}`)).status).toBe(400);
  });

  it("API-11: QR changes bump the version and reach API-2; bad files are refused unchanged; the shop name is fixed", async () => {
    const got = await call(routes.settings.GET, "/api/v1/admin/settings");
    expect(Object.keys(got.json.data).sort()).toEqual(["gcashQr", "username"]);
    expect("PATCH" in routes.settings).toBe(false);

    const v0 = await version();
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    const big = Buffer.concat([PNG, Buffer.alloc(204_800)]);
    for (const [bytes, type, name] of [
      [svg, "image/svg+xml", "qr.svg"],
      [svg, "image/png", "qr.png"],
      [Buffer.from("not an image"), "image/png", "qr.png"],
      [big, "image/png", "big.png"],
      [PNG, "image/gif", "qr.gif"],
    ] as const) {
      const r = await upload(bytes, type, name);
      expect(r.status, name).toBe(400);
      expect(r.json.error.code).toBe("VALIDATION_ERROR");
    }
    expect(await version()).toBe(v0);

    const up = await upload(PNG, "image/png", "qr.png");
    expect(up.status).toBe(200);
    const dataUrl = `data:image/png;base64,${PNG.toString("base64")}`;
    expect(up.json.data).toEqual({ version: v0 + 1, gcashQr: dataUrl });
    expect((await call(routes.settings.GET, "/api/v1/admin/settings")).json.data.gcashQr).toBe(
      dataUrl,
    );
    expect((await catalog()).settings).toEqual({ gcashQr: dataUrl, shopName: "Lelelemon" });

    const cleared = await call(routes.qr.DELETE, "/api/v1/admin/settings/qr", { method: "DELETE" });
    expect(cleared.json.data).toEqual({ version: v0 + 2, gcashQr: null });
    expect((await catalog()).settings.gcashQr).toBeNull();
  });
});
