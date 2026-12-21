import Dexie, { type EntityTable } from "dexie";

// Kiosk offline store (ADR-2, ADR-3). Browser only: orders, cart and the key never touch localStorage.

export type Size = "M" | "L";

export type SeriesRow = { id: string; name: string; slug: string; sortOrder: number };
export type VariantRow = { id: string; size: Size; priceCentavos: number };
export type ProductRow = {
  id: string;
  seriesId: string;
  name: string;
  sortOrder: number;
  variants: VariantRow[];
  /** Product photo as a data URL (PNG/JPEG/WebP), stored with the catalog so it shows offline. */
  image?: string | null;
};
export type IngredientRow = { id: string; name: string; unit: string };
export type RecipeRow = { variantId: string; ingredientId: string; qty: number };
export type AddonRow = {
  id: string;
  name: string;
  priceCentavos: number;
  ingredientId: string;
  qtyPerAddon: number;
  sortOrder: number;
};
export type StockRow = { ingredientId: string; qty: number };

/** One cart line. Name, size and prices are snapshotted when the drink is added (FR-20). */
export type CartRow = {
  id: string;
  variantId: string;
  productName: string;
  size: Size;
  unitPriceCentavos: number;
  qty: number;
  addons: { id: string; name: string; priceCentavos: number }[];
  addedAt: number;
};

export type PaymentMethod = "CASH" | "GCASH";

/** API-1 order payload. Never carries the local display number. */
export type OrderPayload = {
  id: string;
  createdAtClient: string;
  paymentMethod: PaymentMethod;
  totalCentavos: number;
  cashReceivedCentavos: number | null;
  changeCentavos: number | null;
  items: {
    id: string;
    variantId: string;
    qty: number;
    unitPriceCentavos: number;
    addonIds: string[];
    /** Add-on price snapshots, same order as addonIds. Absent on Phase 4 rows. */
    addonPricesCentavos?: number[];
  }[];
  movements: { ingredientId: string; qtyDelta: number; reason: "sale" }[];
};

export type OutboxRow = {
  id: string;
  payload: OrderPayload;
  /** Local receipt snapshot (names, sizes, add-ons) for staff screens; not sent. */
  lines: CartRow[];
  /** Display-only order number for SCR-5; the server assigns order_no. */
  localNo: number;
  queuedAt: number;
  /** Set when API-1 rejected the order (validation, not network): kept for review, never retried. */
  rejected?: { code: string; message: string };
};

export type LocalMovementRow = {
  id?: number;
  orderId: string;
  ingredientId: string;
  qtyDelta: number;
  reason: "sale";
};

export type Meta = {
  appKey: string;
  lastSync: number;
  catalogVersion: number;
  localOrderCounter: number;
  persistAsked: boolean;
  /** Server minus device time at the last good API-2 response (FAIL-12); null if unknown. */
  clockSkewMs: number | null;
};
export type Settings = { gcashQr: string | null };

type KV<T> = { [K in keyof T]: { key: K; value: T[K] } }[keyof T];

export class KioskDB extends Dexie {
  series!: EntityTable<SeriesRow, "id">;
  products!: EntityTable<ProductRow, "id">;
  ingredients!: EntityTable<IngredientRow, "id">;
  recipes!: Dexie.Table<RecipeRow, [string, string]>;
  addons!: EntityTable<AddonRow, "id">;
  stock!: EntityTable<StockRow, "ingredientId">;
  settings!: Dexie.Table<KV<Settings>, keyof Settings>;
  cart!: EntityTable<CartRow, "id">;
  outbox!: EntityTable<OutboxRow, "id">;
  localMovements!: EntityTable<LocalMovementRow, "id">;
  meta!: Dexie.Table<KV<Meta>, keyof Meta>;

  constructor(name = "lelelemon-kiosk") {
    super(name);
    this.version(1).stores({
      series: "id",
      products: "id, seriesId",
      ingredients: "id",
      recipes: "[variantId+ingredientId], variantId",
      addons: "id",
      stock: "ingredientId",
      settings: "key",
      cart: "id, addedAt",
      outbox: "id, queuedAt",
      localMovements: "++id, orderId",
      meta: "key",
    });
  }
}

let instance: KioskDB | undefined;

export function getDb(): KioskDB {
  instance ??= new KioskDB();
  return instance;
}

export async function getMeta<K extends keyof Meta>(
  db: KioskDB,
  key: K,
): Promise<Meta[K] | undefined> {
  const row = await db.meta.get(key);
  return row?.value as Meta[K] | undefined;
}

export async function setMeta<K extends keyof Meta>(db: KioskDB, key: K, value: Meta[K]) {
  await db.meta.put({ key, value } as KV<Meta>);
}

export async function getSettings(db: KioskDB): Promise<Settings> {
  const rows = await db.settings.toArray();
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Partial<Settings>;
  return { gcashQr: map.gcashQr ?? null };
}
