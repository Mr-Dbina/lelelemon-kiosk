import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";

// Runs against the configured database (DATABASE_URL from env or .env.local). Writes happen only
// inside transactions that are always rolled back.
if (!process.env.DATABASE_URL && existsSync(".env.local")) process.loadEnvFile(".env.local");

const TABLES = [
  "addons",
  "ingredients",
  "order_item_addons",
  "order_items",
  "orders",
  "product_variants",
  "products",
  "recipes",
  "series",
  "settings",
  "stock_movements",
  "users",
];

const CHECKS = [
  "ck_users_username",
  "ck_users_failed",
  "ck_variants_size",
  "ck_variants_price",
  "ck_products_image_size",
  "ck_products_image_mime",
  "ck_ingredients_unit",
  "ck_ingredients_threshold",
  "ck_recipes_qty",
  "ck_addons_price",
  "ck_addons_qty",
  "ck_orders_status",
  "ck_orders_method",
  "ck_orders_total",
  "ck_orders_cash",
  "ck_orders_change",
  "ck_orders_void",
  "ck_order_items_price",
  "ck_order_items_qty",
  "ck_oia_price",
  "ck_movements_delta",
  "ck_movements_reason",
  "ck_movements_order",
  "ck_movements_user",
  "ck_settings_singleton",
  "ck_settings_version",
  "ck_settings_qr_size",
];

class Rollback extends Error {}

describe.skipIf(!process.env.DATABASE_URL)("database schema", () => {
  const prisma = new PrismaClient();
  afterAll(() => prisma.$disconnect());

  /** Runs fn in a transaction that is always rolled back; returns the error fn threw, if any. */
  async function attempt(fn: (tx: PrismaClient) => Promise<unknown>): Promise<string> {
    try {
      await prisma.$transaction(async (tx) => {
        await fn(tx as PrismaClient);
        throw new Rollback();
      });
    } catch (error) {
      if (error instanceof Rollback) return "";
      return error instanceof Error ? error.message : String(error);
    }
    return "";
  }

  it("has all 12 tables", async () => {
    const rows = await prisma.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'
      ORDER BY table_name`;
    expect(rows.map((r) => r.table_name)).toEqual(TABLES);
  });

  it("has the expression and partial unique indexes", async () => {
    const rows = await prisma.$queryRaw<{ indexname: string; indexdef: string }[]>`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = 'public' AND indexname IN ('uq_users_username', 'uq_movements_order_ingredient_reason')
      ORDER BY indexname`;
    expect(rows).toHaveLength(2);
    expect(rows[0]!.indexdef).toMatch(
      /UNIQUE INDEX .* \(order_id, ingredient_id, reason\) WHERE \(order_id IS NOT NULL\)/,
    );
    expect(rows[1]!.indexdef).toMatch(/UNIQUE INDEX .* \(lower\(\(username\)::text\)\)/);
  });

  it("has the other unique constraints", async () => {
    const rows = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexdef LIKE 'CREATE UNIQUE%'`;
    const names = rows.map((r) => r.indexname);
    for (const name of [
      "uq_variants_product_size",
      "uq_recipes_variant_ingredient",
      "uq_oia_item_addon",
      "orders_order_no_key",
      "series_slug_key",
      "products_slug_key",
      "ingredients_slug_key",
      "addons_slug_key",
    ]) {
      expect(names).toContain(name);
    }
  });

  it("has every CHECK constraint", async () => {
    const rows = await prisma.$queryRaw<{ conname: string }[]>`
      SELECT conname FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace`;
    expect(rows.map((r) => r.conname).sort()).toEqual([...CHECKS].sort());
  });

  it("rejects a negative price", async () => {
    const error = await attempt(
      (tx) =>
        tx.$executeRaw`INSERT INTO product_variants (product_id, size, price_centavos) VALUES (${randomUUID()}::uuid, 'M', -1)`,
    );
    expect(error).toMatch(/ck_variants_price/);
  });

  it("rejects an oversized, SVG or unpaired product image (rolled back)", async () => {
    const big = Buffer.alloc(204_801);
    const set = (image: Buffer | null, mime: string | null) =>
      attempt(
        (tx) =>
          tx.$executeRaw`UPDATE products SET image = ${image}, image_mime = ${mime} WHERE id = (SELECT id FROM products LIMIT 1)`,
      );
    expect(await set(big, "image/png")).toMatch(/ck_products_image_size/);
    expect(await set(Buffer.from("<svg/>"), "image/svg+xml")).toMatch(/ck_products_image_mime/);
    expect(await set(Buffer.from([1]), null)).toMatch(/ck_products_image_mime/);
    expect(await set(Buffer.from([1]), "image/png")).toBe("");
  });

  it("rejects qty_delta = 0", async () => {
    const error = await attempt(
      (tx) =>
        tx.$executeRaw`INSERT INTO stock_movements (ingredient_id, qty_delta, reason, order_id) VALUES (${randomUUID()}::uuid, 0, 'sale', ${randomUUID()}::uuid)`,
    );
    expect(error).toMatch(/ck_movements_delta/);
  });

  it("rejects a GCASH order with cash received", async () => {
    const error = await attempt(
      (tx) =>
        tx.$executeRaw`INSERT INTO orders (id, payment_method, total_centavos, cash_received_centavos, created_at_client) VALUES (${randomUUID()}::uuid, 'GCASH', 4900, 5000, now())`,
    );
    expect(error).toMatch(/ck_orders_cash/);
  });

  it("rejects a CASH order with cash below total", async () => {
    const error = await attempt(
      (tx) =>
        tx.$executeRaw`INSERT INTO orders (id, payment_method, total_centavos, cash_received_centavos, created_at_client) VALUES (${randomUUID()}::uuid, 'CASH', 9800, 9000, now())`,
    );
    expect(error).toMatch(/ck_orders_cash/);
  });

  it("rejects a second settings row", async () => {
    const error = await attempt((tx) => tx.$executeRaw`INSERT INTO settings (id) VALUES (2)`);
    expect(error).toMatch(/ck_settings_singleton/);
  });

  it("rejects uppercase and duplicate usernames", async () => {
    expect(
      await attempt(
        (tx) =>
          tx.$executeRaw`INSERT INTO users (username, password_hash) VALUES ('Schema_Test', 'x')`,
      ),
    ).toMatch(/ck_users_username/);
    const error = await attempt(async (tx) => {
      await tx.$executeRaw`INSERT INTO users (username, password_hash) VALUES ('schema_test', 'x')`;
      await tx.$executeRaw`INSERT INTO users (username, password_hash) VALUES ('schema_test', 'x')`;
    });
    expect(error).toMatch(/23505.*lower\(username/); // uq_users_username
  });

  it("rejects a duplicate (order_id, ingredient_id, reason) movement but allows its void", async () => {
    const orderId = randomUUID();
    const ingredientId = randomUUID();
    const setup = async (tx: PrismaClient) => {
      await tx.$executeRaw`INSERT INTO ingredients (id, name, slug, unit) VALUES (${ingredientId}::uuid, 'Schema Test', 'schema-test', 'ml')`;
      await tx.$executeRaw`INSERT INTO orders (id, payment_method, total_centavos, created_at_client) VALUES (${orderId}::uuid, 'GCASH', 4900, now())`;
      await tx.$executeRaw`INSERT INTO stock_movements (ingredient_id, qty_delta, reason, order_id) VALUES (${ingredientId}::uuid, -180, 'sale', ${orderId}::uuid)`;
    };

    expect(
      await attempt(async (tx) => {
        await setup(tx);
        await tx.$executeRaw`INSERT INTO stock_movements (ingredient_id, qty_delta, reason, order_id) VALUES (${ingredientId}::uuid, 180, 'void', ${orderId}::uuid)`;
      }),
    ).toBe("");

    expect(
      await attempt(async (tx) => {
        await setup(tx);
        await tx.$executeRaw`INSERT INTO stock_movements (ingredient_id, qty_delta, reason, order_id) VALUES (${ingredientId}::uuid, -180, 'sale', ${orderId}::uuid)`;
      }),
    ).toMatch(/23505.*\(order_id, ingredient_id, reason\)/); // uq_movements_order_ingredient_reason
  });
});
