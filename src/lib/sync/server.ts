import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { MAX_CENTAVOS } from "@/lib/money";
import { getStockLevels, saleMovements } from "@/lib/stock";
import { qrDataUrl } from "@/lib/admin/qr-url";
import { toStockCatalog } from "./availability";
import type { FullCatalog } from "./catalog";

// Server-only service for API-1 and API-2. Imports Prisma: never import from a client component.

/** API-2 catalog: active series, active products with their active variants, and active add-ons. */
export async function loadCatalog(): Promise<FullCatalog["catalog"]> {
  const [series, products, ingredients, addons] = await Promise.all([
    db.series.findMany({
      where: { isActive: true },
      select: { id: true, name: true, slug: true, sortOrder: true },
    }),
    db.product.findMany({
      where: { isActive: true, series: { isActive: true }, variants: { some: { isActive: true } } },
      select: {
        id: true,
        seriesId: true,
        name: true,
        sortOrder: true,
        image: true,
        imageMime: true,
        variants: {
          where: { isActive: true },
          select: {
            id: true,
            size: true,
            priceCentavos: true,
            recipes: { select: { ingredientId: true, qty: true } },
          },
        },
      },
    }),
    db.ingredient.findMany({ select: { id: true, name: true, unit: true } }),
    db.addon.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        priceCentavos: true,
        ingredientId: true,
        qtyPerAddon: true,
        sortOrder: true,
      },
    }),
  ]);
  return {
    series,
    products: products.map(({ variants, image, imageMime, ...p }) => ({
      ...p,
      image: qrDataUrl(image, imageMime),
      variants: variants.map((v) => ({
        id: v.id,
        size: v.size as "M" | "L",
        priceCentavos: v.priceCentavos,
      })),
    })),
    ingredients,
    recipes: products.flatMap((p) =>
      p.variants.flatMap((v) =>
        v.recipes.map((r) => ({
          variantId: v.id,
          ingredientId: r.ingredientId,
          qty: r.qty.toNumber(),
        })),
      ),
    ),
    addons: addons.map((a) => ({ ...a, qtyPerAddon: a.qtyPerAddon.toNumber() })),
  };
}

/** Stock on hand for every ingredient (0 when it has no movements). */
export async function loadStock(ingredientIds: string[]): Promise<Record<string, number>> {
  const levels = await getStockLevels(db);
  return Object.fromEntries(ingredientIds.map((id) => [id, levels[id] ?? 0]));
}

const uuid = z.uuid();
const centavos = z.number().int().min(0).max(MAX_CENTAVOS);

/** One API-1 order. Movements are accepted for shape only: the server recomputes them from recipes. */
export const orderSchema = z.object({
  id: uuid,
  createdAtClient: z.iso.datetime(),
  paymentMethod: z.enum(["CASH", "GCASH"]),
  totalCentavos: centavos,
  cashReceivedCentavos: centavos.nullable(),
  changeCentavos: centavos.nullable(),
  items: z
    .array(
      z
        .object({
          id: uuid,
          variantId: uuid,
          qty: z.number().int().min(1).max(100),
          unitPriceCentavos: centavos,
          addonIds: z
            .array(uuid)
            .max(10)
            .refine((ids) => new Set(ids).size === ids.length, "duplicate add-on"),
          // Add-on price snapshots, same order as addonIds. Optional only for Phase 4 outbox rows queued
          // before it existed: those fall back to the current server price.
          addonPricesCentavos: z.array(centavos).max(10).optional(),
        })
        .refine(
          (i) => !i.addonPricesCentavos || i.addonPricesCentavos.length === i.addonIds.length,
          "add-on prices must match add-ons",
        ),
    )
    .min(1)
    .max(100),
  movements: z
    .array(z.object({ ingredientId: uuid, qtyDelta: z.number(), reason: z.literal("sale") }))
    .max(500),
});

/** Batch envelope only; each order is validated on its own so one bad order never rejects the batch (FAIL-10). */
export const pushSchema = z.object({ orders: z.array(z.unknown()).min(1).max(100) });

export type Rejection = { id: string | null; code: string; message: string };
export type PushResult = { accepted: string[]; duplicates: string[]; rejected: Rejection[] };

class Reject extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

type Catalog = Awaited<ReturnType<typeof loadCatalog>>;

/** Lookups built once per request from the active catalog. */
function indexCatalog(catalog: Catalog) {
  const variants = new Map(
    catalog.products.flatMap((p) =>
      p.variants.map((v) => [v.id, { name: p.name, size: v.size, priceCentavos: v.priceCentavos }]),
    ),
  );
  return {
    variants,
    addons: new Map(catalog.addons.map((a) => [a.id, a])),
    ingredients: new Set(catalog.ingredients.map((i) => i.id)),
    stock: toStockCatalog(catalog.products, catalog.recipes, catalog.addons),
  };
}

type Order = z.infer<typeof orderSchema>;

/** Add-on price snapshot for item i, add-on k (falls back to the server price for legacy payloads). */
const addonPrice = (i: Order["items"][number], k: number, index: ReturnType<typeof indexCatalog>) =>
  i.addonPricesCentavos?.[k] ?? index.addons.get(i.addonIds[k]!)!.priceCentavos;

/** Business checks of API-1 (FR-22). Throws Reject; returns the server-recomputed movements. */
function check(order: Order, index: ReturnType<typeof indexCatalog>) {
  const known =
    order.items.every(
      (i) => index.variants.has(i.variantId) && i.addonIds.every((a) => index.addons.has(a)),
    ) && order.movements.every((m) => index.ingredients.has(m.ingredientId));
  if (!known)
    throw new Reject("UNKNOWN_REFERENCE", "Order references an unknown or inactive item.");

  // Item and add-on prices are the snapshots taken when the drink was added (FR-20), so an offline
  // price edit never rejects a paid order. The server still recomputes the total from them.
  const total = order.items.reduce(
    (sum, i) =>
      sum +
      (i.unitPriceCentavos + i.addonIds.reduce((s, _, k) => s + addonPrice(i, k, index), 0)) *
        i.qty,
    0,
  );
  if (total !== order.totalCentavos)
    throw new Reject("TOTAL_MISMATCH", "Order total does not match its items.");

  // Ids and centavos only: no payment or customer data.
  const warnDiff = (kind: string, refId: string, snapshot: number, current: number) => {
    if (snapshot !== current)
      logger.warn("sync price snapshot differs", {
        route: "/api/v1/sync/orders",
        orderId: order.id,
        kind,
        refId,
        snapshotCentavos: snapshot,
        currentCentavos: current,
      });
  };
  for (const i of order.items) {
    warnDiff(
      "item",
      i.variantId,
      i.unitPriceCentavos,
      index.variants.get(i.variantId)!.priceCentavos,
    );
    i.addonIds.forEach((a, k) =>
      warnDiff("addon", a, addonPrice(i, k, index), index.addons.get(a)!.priceCentavos),
    );
  }

  const { cashReceivedCentavos: cash, changeCentavos: change } = order;
  const cashOk =
    order.paymentMethod === "CASH"
      ? cash !== null && cash >= total && change === cash - total
      : cash === null && change === null;
  if (!cashOk) throw new Reject("INVALID_CASH", "Cash received or change is invalid.");

  return saleMovements(order.items, index.stock);
}

// Constraint violations (unique, foreign key, check) are permanent: reject that order. Anything else
// (connection loss, timeouts) propagates as a 500 so the kiosk retries; committed orders come back as duplicates.
const PERMANENT = new Set(["P2002", "P2003", "P2004"]);

async function pushOrder(
  order: Order,
  index: ReturnType<typeof indexCatalog>,
): Promise<"accepted" | "duplicate"> {
  let movements: ReturnType<typeof check>;
  try {
    movements = check(order, index);
  } catch (e) {
    // A retried order whose drink was deactivated after its first sync still acks as a duplicate.
    if (e instanceof Reject && (await db.order.count({ where: { id: order.id } })) > 0)
      return "duplicate";
    throw e;
  }
  return db.$transaction(async (tx) => {
    // FAIL-1: the order UUID is the idempotency key. No row back means it already exists: write nothing.
    const inserted = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO "orders" ("id", "payment_method", "total_centavos", "cash_received_centavos",
                            "change_centavos", "created_at_client")
      VALUES (${order.id}::uuid, ${order.paymentMethod}, ${order.totalCentavos},
              ${order.cashReceivedCentavos}, ${order.changeCentavos},
              ${new Date(order.createdAtClient)})
      ON CONFLICT ("id") DO NOTHING
      RETURNING "id"`;
    if (inserted.length === 0) return "duplicate";

    await tx.orderItem.createMany({
      data: order.items.map((i) => {
        const v = index.variants.get(i.variantId)!;
        return {
          id: i.id,
          orderId: order.id,
          variantId: i.variantId,
          productName: v.name,
          size: v.size,
          unitPriceCentavos: i.unitPriceCentavos,
          qty: i.qty,
        };
      }),
    });
    const addons = order.items.flatMap((i) =>
      i.addonIds.map((addonId, k) => ({
        orderItemId: i.id,
        addonId,
        addonName: index.addons.get(addonId)!.name,
        priceCentavos: addonPrice(i, k, index),
      })),
    );
    if (addons.length > 0) await tx.orderItemAddon.createMany({ data: addons });
    // Sales are recorded even if they take stock below zero: the drink was already handed over.
    await tx.stockMovement.createMany({
      data: movements.map((m) => ({
        ingredientId: m.ingredientId,
        qtyDelta: m.qtyDelta,
        reason: "sale",
        orderId: order.id,
      })),
    });
    return "accepted";
  });
}

/** API-1 body: one transaction per order; returns accepted, duplicates and rejected ids. */
export async function pushOrders(orders: unknown[]): Promise<PushResult> {
  const index = indexCatalog(await loadCatalog());
  const result: PushResult = { accepted: [], duplicates: [], rejected: [] };
  for (const raw of orders) {
    const parsed = orderSchema.safeParse(raw);
    if (!parsed.success) {
      const id = (raw as { id?: unknown } | null)?.id;
      result.rejected.push({
        id: typeof id === "string" ? id : null,
        code: "VALIDATION_ERROR",
        message: "Order data is invalid.",
      });
      continue;
    }
    const order = parsed.data;
    try {
      const outcome = await pushOrder(order, index);
      (outcome === "accepted" ? result.accepted : result.duplicates).push(order.id);
    } catch (e) {
      if (e instanceof Reject) {
        result.rejected.push({ id: order.id, code: e.code, message: e.message });
      } else if (e instanceof Prisma.PrismaClientKnownRequestError && PERMANENT.has(e.code)) {
        result.rejected.push({
          id: order.id,
          code: "INVALID_ORDER",
          message: "Order could not be stored.",
        });
      } else throw e;
    }
  }
  return result;
}
