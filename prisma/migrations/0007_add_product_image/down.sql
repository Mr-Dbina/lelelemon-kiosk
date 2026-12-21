-- Reverts MIG-8.
ALTER TABLE "products" DROP CONSTRAINT "ck_products_image_mime";
ALTER TABLE "products" DROP CONSTRAINT "ck_products_image_size";
ALTER TABLE "products" DROP COLUMN "image_mime";
ALTER TABLE "products" DROP COLUMN "image";
