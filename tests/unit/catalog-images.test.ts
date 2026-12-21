import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { pickError } from "@/components/admin/product-image";
import { catalogResponseSchema, storeCatalog } from "@/lib/sync/catalog";
import { getSettings, KioskDB } from "@/lib/sync/dexie";
import { apiCatalog } from "../fixtures/catalog";

const PNG_URL = "data:image/png;base64,iVBORw0KGgo=";

describe("product image pick (client side; the server re-checks)", () => {
  it("accepts PNG, JPEG and WebP and refuses SVG, GIF and huge files", () => {
    expect(pickError({ type: "image/png", size: 1000 })).toBeNull();
    expect(pickError({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(pickError({ type: "image/webp", size: 1000 })).toBeNull();
    expect(pickError({ type: "image/svg+xml", size: 10 })).toMatch(/PNG, JPEG or WebP/);
    expect(pickError({ type: "image/gif", size: 10 })).toMatch(/PNG, JPEG or WebP/);
    expect(pickError({ type: "image/png", size: 16 * 1024 * 1024 })).toMatch(/15 MB/);
  });
});

describe("catalog response: product images and the fixed shop name", () => {
  const withImage = (image: unknown) => ({
    ...apiCatalog,
    catalog: {
      ...apiCatalog.catalog,
      products: apiCatalog.catalog.products.map((p, i) => (i === 0 ? { ...p, image } : p)),
    },
  });

  it("accepts raster data URLs, null and a missing image", () => {
    expect(catalogResponseSchema.safeParse(withImage(PNG_URL)).success).toBe(true);
    expect(catalogResponseSchema.safeParse(withImage(null)).success).toBe(true);
    expect(catalogResponseSchema.safeParse(apiCatalog).success).toBe(true);
  });
  it("refuses SVG and remote image URLs", () => {
    expect(
      catalogResponseSchema.safeParse(withImage("data:image/svg+xml;base64,PHN2Zz4=")).success,
    ).toBe(false);
    expect(catalogResponseSchema.safeParse(withImage("https://evil.example/x.png")).success).toBe(
      false,
    );
  });
  it("accepts settings with or without the legacy shopName", () => {
    const legacy = { ...apiCatalog, settings: { gcashQr: null, shopName: "Lelelemon" } };
    expect(catalogResponseSchema.safeParse(legacy).success).toBe(true);
    expect(catalogResponseSchema.safeParse(apiCatalog).success).toBe(true);
  });
});

describe("storeCatalog", () => {
  let db: KioskDB;
  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it("keeps product images in IndexedDB for offline use and drops the old shopName row", async () => {
    db = new KioskDB(`test-images-${Math.random()}`);
    await db.settings.put({ key: "shopName", value: "Old Name" } as never);
    const data = catalogResponseSchema.parse(withImageFor(PNG_URL));
    if (!data.changed) throw new Error("expected a full catalog");
    await storeCatalog(db, data);
    const first = (await db.products.toArray()).find((p) => p.image);
    expect(first?.image).toBe(PNG_URL);
    expect(await db.settings.get("shopName" as never)).toBeUndefined();
    expect(await getSettings(db)).toEqual({ gcashQr: null });
  });
});

function withImageFor(image: string) {
  return {
    ...apiCatalog,
    catalog: {
      ...apiCatalog.catalog,
      products: apiCatalog.catalog.products.map((p, i) => (i === 0 ? { ...p, image } : p)),
    },
  };
}
