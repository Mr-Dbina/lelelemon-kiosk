-- MIG-1: catalog tables TBL-2 to TBL-7 (Doc 4).

CREATE TABLE "series" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(120) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "series_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "series_name_key" ON "series"("name");
CREATE UNIQUE INDEX "series_slug_key" ON "series"("slug");

CREATE TABLE "products" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "series_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "products_slug_key" ON "products"("slug");
CREATE INDEX "idx_products_series_id" ON "products"("series_id");

CREATE TABLE "product_variants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "product_id" UUID NOT NULL,
    "size" VARCHAR(8) NOT NULL,
    "price_centavos" INTEGER NOT NULL DEFAULT 4900,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_variants_size" CHECK ("size" IN ('M', 'L')),
    CONSTRAINT "ck_variants_price" CHECK ("price_centavos" BETWEEN 0 AND 10000000)
);
CREATE UNIQUE INDEX "uq_variants_product_size" ON "product_variants"("product_id", "size");
CREATE INDEX "idx_variants_product_id" ON "product_variants"("product_id");

CREATE TABLE "ingredients" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(120) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "unit" VARCHAR(16) NOT NULL,
    "low_threshold" DECIMAL(12,3) NOT NULL DEFAULT 10,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ingredients_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_ingredients_unit" CHECK ("unit" IN ('pc', 'ml', 'bottle', 'serving')),
    CONSTRAINT "ck_ingredients_threshold" CHECK ("low_threshold" >= 0)
);
CREATE UNIQUE INDEX "ingredients_name_key" ON "ingredients"("name");
CREATE UNIQUE INDEX "ingredients_slug_key" ON "ingredients"("slug");

CREATE TABLE "recipes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "variant_id" UUID NOT NULL,
    "ingredient_id" UUID NOT NULL,
    "qty" DECIMAL(12,3) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "recipes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_recipes_qty" CHECK ("qty" > 0)
);
CREATE UNIQUE INDEX "uq_recipes_variant_ingredient" ON "recipes"("variant_id", "ingredient_id");
CREATE INDEX "idx_recipes_ingredient_id" ON "recipes"("ingredient_id");

CREATE TABLE "addons" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(120) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "price_centavos" INTEGER NOT NULL DEFAULT 1000,
    "ingredient_id" UUID NOT NULL,
    "qty_per_addon" DECIMAL(12,3) NOT NULL DEFAULT 1,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "addons_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_addons_price" CHECK ("price_centavos" BETWEEN 0 AND 10000000),
    CONSTRAINT "ck_addons_qty" CHECK ("qty_per_addon" > 0)
);
CREATE UNIQUE INDEX "addons_name_key" ON "addons"("name");
CREATE UNIQUE INDEX "addons_slug_key" ON "addons"("slug");
CREATE INDEX "idx_addons_ingredient_id" ON "addons"("ingredient_id");

ALTER TABLE "products" ADD CONSTRAINT "fk_products_series_id" FOREIGN KEY ("series_id") REFERENCES "series"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "product_variants" ADD CONSTRAINT "fk_variants_product_id" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recipes" ADD CONSTRAINT "fk_recipes_variant_id" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recipes" ADD CONSTRAINT "fk_recipes_ingredient_id" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "addons" ADD CONSTRAINT "fk_addons_ingredient_id" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
