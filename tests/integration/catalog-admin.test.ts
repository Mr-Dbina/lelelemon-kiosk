import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Ingredient and product CRUD against the configured database (run it on Neon `preview` only).
// Everything is made with a per-run tag and removed in afterAll; the settings row is restored and
// row counts must match the baseline.
if (!process.env.DATABASE_URL && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!process.env.DATABASE_URL)("admin catalog CRUD", { timeout: 60_000 }, async () => {
  const { db } = await import("@/lib/db");
  const { hashPassword } = await import("@/lib/auth");
  const { SESSION_COOKIE, signSession } = await import("@/lib/auth-token");
  const inventory = await import("@/app/api/v1/admin/inventory/route");
  const ingredientById = await import("@/app/api/v1/admin/inventory/[id]/route");
  const products = await import("@/app/api/v1/admin/products/route");
  const productById = await import("@/app/api/v1/admin/products/[id]/route");
  const productImage = await import("@/app/api/v1/admin/products/[id]/image/route");
  const catalogRoute = (await import("@/app/api/v1/sync/catalog/route")).GET;
  const ordersRoute = (await import("@/app/api/v1/sync/orders/route")).POST;
  const KEY = process.env.KIOSK_API_KEY!;

  const tag = randomUUID().slice(0, 8);
  let token = "";
  let userId = "";
  let seriesId = "";
  const ingredientIds: string[] = [];
  const productIds: string[] = [];
  const orderIds: string[] = [];
  let settingsBefore: { catalog_version: number; updated_at: Date };
  let baseline: number[];
  const counts = () =>
    Promise.all([
      db.ingredient.count(),
      db.product.count(),
      db.productVariant.count(),
      db.recipe.count(),
      db.order.count(),
      db.stockMovement.count(),
    ]);

  beforeAll(async () => {
    baseline = await counts();
    settingsBefore = (
      await db.$queryRaw<
        { catalog_version: number; updated_at: Date }[]
      >`SELECT catalog_version, updated_at FROM settings WHERE id = 1`
    )[0]!;
    const user = await db.user.create({
      data: {
        username: `authtest-cat-${tag}`,
        passwordHash: await hashPassword("correct-horse-1"),
        mustChangePassword: false,
      },
    });
    userId = user.id;
    token = await signSession({ sub: user.id, sv: user.sessionVersion, mcp: false });
    seriesId = (await db.series.findFirstOrThrow({ where: { isActive: true } })).id;
  });

  afterAll(async () => {
    const items = await db.orderItem.findMany({ where: { orderId: { in: orderIds } } });
    await db.$transaction([
      db.stockMovement.deleteMany({
        where: {
          OR: [{ orderId: { in: orderIds } }, { userId }, { ingredientId: { in: ingredientIds } }],
        },
      }),
      db.orderItem.deleteMany({ where: { id: { in: items.map((i) => i.id) } } }),
      db.order.deleteMany({ where: { id: { in: orderIds } } }),
      db.product.deleteMany({ where: { id: { in: productIds } } }),
      db.ingredient.deleteMany({ where: { id: { in: ingredientIds } } }),
      db.user.deleteMany({ where: { id: userId } }),
    ]);
    const s = settingsBefore;
    await db.$executeRaw`UPDATE settings SET catalog_version = ${s.catalog_version}, updated_at = ${s.updated_at} WHERE id = 1`;
    expect(await counts()).toEqual(baseline);
    await db.$disconnect();
  });

  async function call(
    handler: (r: NextRequest, ctx: never) => Promise<Response>,
    url: string,
    method = "GET",
    body?: unknown,
    params: Record<string, string> = {},
  ) {
    const res = await handler(
      new NextRequest(`http://localhost${url}`, {
        method,
        headers: {
          cookie: `${SESSION_COOKIE}=${token}`,
          ...(body !== undefined && { "content-type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      { params: Promise.resolve(params) } as never,
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, json: (await res.json()) as any };
  }
  const version = async () =>
    (await db.settings.findUniqueOrThrow({ where: { id: 1 } })).catalogVersion;
  const catalog = async () =>
    (await catalogRoute(
      new Request("http://localhost/api/v1/sync/catalog", { headers: { "x-kiosk-key": KEY } }),
    ).then((r) => r.json())) as {
      catalog: {
        products: { id: string; name: string; variants: { id: string; priceCentavos: number }[] }[];
        recipes: { variantId: string; ingredientId: string; qty: number }[];
        ingredients: { id: string; name: string }[];
      };
      stock: Record<string, number>;
    };

  it("ingredients: create with opening stock, reject bad input and duplicates, edit, guard delete", async () => {
    const name = `Test Mango ${tag}`;
    const v0 = await version();
    const created = await call(inventory.POST, "/api/v1/admin/inventory", "POST", {
      name,
      unit: "ml",
      lowThreshold: 100,
      initialStock: 500,
    });
    expect(created.status).toBe(201);
    const id = created.json.data.id as string;
    ingredientIds.push(id);
    expect(await version()).toBe(v0 + 1);
    const cat = await catalog();
    expect(cat.catalog.ingredients.some((i) => i.id === id)).toBe(true);
    expect(cat.stock[id]).toBe(500);

    for (const bad of [
      { name: "", unit: "ml", lowThreshold: 1 },
      { name: "X", unit: "kg", lowThreshold: 1 },
      { name: "X", unit: "ml", lowThreshold: 1.5 },
      { name: "X", unit: "ml", lowThreshold: -1 },
      { name: "X", unit: "ml", lowThreshold: 1, initialStock: 0.5 },
    ])
      expect((await call(inventory.POST, "/api/v1/admin/inventory", "POST", bad)).status).toBe(400);
    const dup = await call(inventory.POST, "/api/v1/admin/inventory", "POST", {
      name: name.toUpperCase(),
      unit: "ml",
      lowThreshold: 1,
    });
    expect(dup.status).toBe(409);

    const edited = await call(
      ingredientById.PATCH,
      `/api/v1/admin/inventory/${id}`,
      "PATCH",
      { name: `${name} Puree`, unit: "ml", lowThreshold: 50 },
      { id },
    );
    expect(edited.status).toBe(200);
    expect((await db.ingredient.findUniqueOrThrow({ where: { id } })).name).toBe(`${name} Puree`);

    // Has stock history (opening stock): kept.
    const kept = await call(
      ingredientById.DELETE,
      `/api/v1/admin/inventory/${id}`,
      "DELETE",
      undefined,
      { id },
    );
    expect(kept.status).toBe(409);
    expect(kept.json.error.code).toBe("HAS_HISTORY");

    // No stock and unused: deleted.
    const bare = await call(inventory.POST, "/api/v1/admin/inventory", "POST", {
      name: `Test Bare ${tag}`,
      unit: "pc",
      lowThreshold: 0,
    });
    const bareId = bare.json.data.id as string;
    ingredientIds.push(bareId);
    const gone = await call(
      ingredientById.DELETE,
      `/api/v1/admin/inventory/${bareId}`,
      "DELETE",
      undefined,
      { id: bareId },
    );
    expect(gone.status).toBe(200);
    expect(await db.ingredient.count({ where: { id: bareId } })).toBe(0);
  });

  it("products: create reaches the catalog and deducts its recipe; in-use ingredient and sold product are protected", async () => {
    const ingredientId = ingredientIds[0]!;
    const body = {
      name: `Test Mango Lemonade ${tag}`,
      seriesId,
      sizes: [{ size: "M", priceCentavos: 6500, recipe: [{ ingredientId, qty: 30 }] }],
    };
    expect(
      (await call(products.POST, "/api/v1/admin/products", "POST", { ...body, sizes: [] })).status,
    ).toBe(400);
    const v0 = await version();
    const created = await call(products.POST, "/api/v1/admin/products", "POST", body);
    expect(created.status).toBe(201);
    const id = created.json.data.id as string;
    productIds.push(id);
    expect(await version()).toBe(v0 + 1);
    expect((await call(products.POST, "/api/v1/admin/products", "POST", body)).status).toBe(409);

    let cat = await catalog();
    const product = cat.catalog.products.find((p) => p.id === id)!;
    const variantId = product.variants[0]!.id;
    expect(product.variants[0]!.priceCentavos).toBe(6500);
    expect(cat.catalog.recipes).toContainEqual({ variantId, ingredientId, qty: 30 });

    // Edit: add Large, change the Medium recipe.
    const edited = await call(
      productById.PATCH,
      `/api/v1/admin/products/${id}`,
      "PATCH",
      {
        ...body,
        sizes: [
          { size: "M", priceCentavos: 6500, recipe: [{ ingredientId, qty: 25 }] },
          { size: "L", priceCentavos: 7500, recipe: [{ ingredientId, qty: 40 }] },
        ],
      },
      { id },
    );
    expect(edited.status).toBe(200);
    cat = await catalog();
    expect(cat.catalog.products.find((p) => p.id === id)!.variants).toHaveLength(2);
    expect(cat.catalog.recipes).toContainEqual({ variantId, ingredientId, qty: 25 });

    // The ingredient is now in a recipe: delete is refused and names the product.
    const used = await call(
      ingredientById.DELETE,
      `/api/v1/admin/inventory/${ingredientId}`,
      "DELETE",
      undefined,
      { id: ingredientId },
    );
    expect(used.status).toBe(409);
    expect(used.json.error.message).toContain(body.name);

    // A sale deducts the new recipe.
    const orderId = randomUUID();
    orderIds.push(orderId);
    const push = await ordersRoute(
      new Request("http://localhost/api/v1/sync/orders", {
        method: "POST",
        headers: { "x-kiosk-key": KEY, "content-type": "application/json" },
        body: JSON.stringify({
          orders: [
            {
              id: orderId,
              createdAtClient: new Date().toISOString(),
              paymentMethod: "GCASH",
              totalCentavos: 6500,
              cashReceivedCentavos: null,
              changeCentavos: null,
              items: [
                { id: randomUUID(), variantId, qty: 1, unitPriceCentavos: 6500, addonIds: [] },
              ],
              movements: [],
            },
          ],
        }),
      }),
    );
    expect((await push.json()).accepted).toEqual([orderId]);
    expect((await catalog()).stock[ingredientId]).toBe(475);

    // Sold: delete archives it; the order keeps its item and the kiosk no longer gets it.
    const del = await call(
      productById.DELETE,
      `/api/v1/admin/products/${id}`,
      "DELETE",
      undefined,
      { id },
    );
    expect(del.json.data.archived).toBe(true);
    expect((await db.product.findUniqueOrThrow({ where: { id } })).isActive).toBe(false);
    expect(await db.orderItem.count({ where: { orderId } })).toBe(1);
    expect((await catalog()).catalog.products.some((p) => p.id === id)).toBe(false);
  });

  it("product photo: SVG, fakes and oversize files are refused; PNG reaches API-2; remove clears it", async () => {
    const created = await call(products.POST, "/api/v1/admin/products", "POST", {
      name: `Test Photo ${tag}`,
      seriesId,
      sizes: [
        { size: "M", priceCentavos: 4900, recipe: [{ ingredientId: ingredientIds[0], qty: 1 }] },
      ],
    });
    const id = created.json.data.id as string;
    productIds.push(id);
    const PNG = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    const send = async (bytes: Uint8Array, type: string, method = "POST") => {
      const form = new FormData();
      form.append("file", new File([Buffer.from(bytes)], "photo", { type }));
      const res = await (method === "POST" ? productImage.POST : productImage.DELETE)(
        new NextRequest(`http://localhost/api/v1/admin/products/${id}/image`, {
          method,
          headers: { cookie: `${SESSION_COOKIE}=${token}` },
          body: method === "POST" ? form : undefined,
        }),
        { params: Promise.resolve({ id }) },
      );
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return { status: res.status, json: (await res.json()) as any };
    };
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
    for (const [bytes, type] of [
      [svg, "image/svg+xml"],
      [svg, "image/png"],
      [Buffer.concat([PNG, Buffer.alloc(204_800)]), "image/png"],
      [PNG, "image/gif"],
    ] as const)
      expect((await send(bytes, type)).status, type).toBe(400);

    const v0 = await version();
    const up = await send(PNG, "image/png");
    expect(up.status).toBe(200);
    const dataUrl = `data:image/png;base64,${PNG.toString("base64")}`;
    expect(up.json.data.image).toBe(dataUrl);
    expect(await version()).toBe(v0 + 1);
    const listed = (await call(products.GET, "/api/v1/admin/products")).json.data.products;
    expect(listed.find((p: { id: string }) => p.id === id).image).toBe(dataUrl);
    const inCatalog = (await catalog()).catalog.products.find((p) => p.id === id) as {
      image?: string | null;
    };
    expect(inCatalog.image).toBe(dataUrl);

    expect((await send(PNG, "", "DELETE")).json.data.image).toBeNull();
    expect(
      ((await catalog()).catalog.products.find((p) => p.id === id) as { image?: string | null })
        .image,
    ).toBeNull();
  });

  it("products: one never sold is deleted with its sizes and recipes", async () => {
    const created = await call(products.POST, "/api/v1/admin/products", "POST", {
      name: `Test Unsold ${tag}`,
      seriesId,
      sizes: [
        { size: "L", priceCentavos: 5900, recipe: [{ ingredientId: ingredientIds[0], qty: 1 }] },
      ],
    });
    const id = created.json.data.id as string;
    productIds.push(id);
    const del = await call(
      productById.DELETE,
      `/api/v1/admin/products/${id}`,
      "DELETE",
      undefined,
      { id },
    );
    expect(del.json.data.archived).toBe(false);
    expect(await db.product.count({ where: { id } })).toBe(0);
    expect(await db.productVariant.count({ where: { productId: id } })).toBe(0);
    expect(
      (await call(productById.DELETE, `/api/v1/admin/products/${id}`, "DELETE", undefined, { id }))
        .status,
    ).toBe(404);
  });
});
