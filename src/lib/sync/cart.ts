import type { AddonRow, CartRow, KioskDB, ProductRow, VariantRow } from "./dexie";

/** TBL-9 qty CHECK 1..100. */
export const MAX_LINE_QTY = 100;

const sameAddons = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** Same drink, size and add-ons already in the cart adds quantity (US-1); otherwise a new line. */
export async function addToCart(
  db: KioskDB,
  product: ProductRow,
  variant: VariantRow,
  addons: AddonRow[],
) {
  await db.transaction("rw", db.cart, async () => {
    const ids = addons.map((a) => a.id);
    const existing = (await db.cart.toArray()).find(
      (c) =>
        c.variantId === variant.id &&
        sameAddons(
          c.addons.map((a) => a.id),
          ids,
        ),
    );
    if (existing) {
      await db.cart.update(existing.id, { qty: Math.min(existing.qty + 1, MAX_LINE_QTY) });
      return;
    }
    const line: CartRow = {
      id: crypto.randomUUID(),
      variantId: variant.id,
      productName: product.name,
      size: variant.size,
      unitPriceCentavos: variant.priceCentavos,
      qty: 1,
      addons: addons.map((a) => ({ id: a.id, name: a.name, priceCentavos: a.priceCentavos })),
      addedAt: Date.now(),
    };
    await db.cart.add(line);
  });
}

export async function setLineQty(db: KioskDB, id: string, qty: number) {
  if (qty < 1) await db.cart.delete(id);
  else await db.cart.update(id, { qty: Math.min(qty, MAX_LINE_QTY) });
}
