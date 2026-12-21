-- MIG-8: optional product photo, stored like the GCash QR (bytes + MIME, 200 KB cap), so it needs no
-- file storage and reaches the kiosk inside the catalog sync.
ALTER TABLE "products" ADD COLUMN "image" BYTEA;
ALTER TABLE "products" ADD COLUMN "image_mime" VARCHAR(32);
ALTER TABLE "products" ADD CONSTRAINT "ck_products_image_size"
    CHECK ("image" IS NULL OR octet_length("image") <= 204800);
ALTER TABLE "products" ADD CONSTRAINT "ck_products_image_mime"
    CHECK (("image" IS NULL) = ("image_mime" IS NULL)
           AND ("image_mime" IS NULL OR "image_mime" IN ('image/png', 'image/jpeg', 'image/webp')));
