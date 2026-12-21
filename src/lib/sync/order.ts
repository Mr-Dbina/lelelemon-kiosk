import { assertCentavos, calculateChange } from "@/lib/money";
import { saleMovements } from "@/lib/stock";
import { availableStock, checkCart, toLines, toStockCatalog } from "./availability";
import {
  getMeta,
  setMeta,
  type CartRow,
  type KioskDB,
  type OrderPayload,
  type PaymentMethod,
} from "./dexie";

export const SAVE_FAILED = "Order not saved. Try again.";

/** Blocks the sale with a message staff can act on; nothing was written. */
export class OrderBlockedError extends Error {}

/** What staff sees when completeOrder throws: the block reason, or the storage error copy. */
export const orderErrorMessage = (error: unknown) =>
  error instanceof OrderBlockedError ? error.message : SAVE_FAILED;

export type CompletedOrder = {
  id: string;
  localNo: number;
  totalCentavos: number;
  changeCentavos: number | null;
  paymentMethod: PaymentMethod;
};

/** Line total from snapshotted prices, integer centavos (FR-3). */
export const lineTotal = (c: CartRow) =>
  (c.unitPriceCentavos + c.addons.reduce((s, a) => s + a.priceCentavos, 0)) * c.qty;

export const cartTotal = (cart: CartRow[]) => cart.reduce((s, c) => s + lineTotal(c), 0);

/**
 * FLOW-1 step 6 / FLOW-2 step 2: one Dexie transaction writes the outbox row, sale movements,
 * display counter and clears the cart. No network. Any failure rolls everything back.
 */
export async function completeOrder(
  db: KioskDB,
  payment: { method: "CASH"; cashCentavos: number } | { method: "GCASH" },
): Promise<CompletedOrder> {
  return db.transaction(
    "rw",
    [db.cart, db.products, db.recipes, db.addons, db.stock, db.localMovements, db.outbox, db.meta],
    async () => {
      const [cart, products, recipes, addons, stock, pending] = await Promise.all([
        db.cart.orderBy("addedAt").toArray(),
        db.products.toArray(),
        db.recipes.toArray(),
        db.addons.toArray(),
        db.stock.toArray(),
        db.localMovements.toArray(),
      ]);
      const catalog = toStockCatalog(products, recipes, addons);
      const blocked = checkCart(cart, catalog, availableStock(stock, pending));
      if (blocked) throw new OrderBlockedError(blocked);

      const totalCentavos = assertCentavos(cartTotal(cart), "total");
      const cash = payment.method === "CASH" ? payment.cashCentavos : null;
      const change = cash === null ? null : calculateChange(totalCentavos, cash);

      const id = crypto.randomUUID();
      const payload: OrderPayload = {
        id,
        createdAtClient: new Date().toISOString(),
        paymentMethod: payment.method,
        totalCentavos,
        cashReceivedCentavos: cash,
        changeCentavos: change,
        items: cart.map((c) => ({
          id: crypto.randomUUID(),
          variantId: c.variantId,
          qty: c.qty,
          unitPriceCentavos: c.unitPriceCentavos,
          addonIds: c.addons.map((a) => a.id),
          addonPricesCentavos: c.addons.map((a) => a.priceCentavos),
        })),
        movements: saleMovements(toLines(cart), catalog).map((m) => ({
          ...m,
          reason: "sale" as const,
        })),
      };

      const localNo = ((await getMeta(db, "localOrderCounter")) ?? 0) + 1;
      await setMeta(db, "localOrderCounter", localNo);
      await db.outbox.add({ id, payload, lines: cart, localNo, queuedAt: Date.now() });
      await db.localMovements.bulkAdd(payload.movements.map((m) => ({ ...m, orderId: id })));
      await db.cart.clear();
      return { id, localNo, totalCentavos, changeCentavos: change, paymentMethod: payment.method };
    },
  );
}
