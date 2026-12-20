-- MIG-2: orders TBL-8, TBL-9, TBL-10 (Doc 4).

CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "order_no" BIGSERIAL NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'PAID',
    "payment_method" VARCHAR(16) NOT NULL,
    "total_centavos" INTEGER NOT NULL,
    "cash_received_centavos" INTEGER,
    "change_centavos" INTEGER,
    "created_at_client" TIMESTAMPTZ(6) NOT NULL,
    "synced_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMPTZ(6),
    "void_reason" VARCHAR(500),
    "device_id" VARCHAR(64) NOT NULL DEFAULT 'kiosk-1',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "orders_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_orders_status" CHECK ("status" IN ('PAID', 'VOIDED')),
    CONSTRAINT "ck_orders_method" CHECK ("payment_method" IN ('CASH', 'GCASH')),
    CONSTRAINT "ck_orders_total" CHECK ("total_centavos" BETWEEN 0 AND 10000000),
    CONSTRAINT "ck_orders_cash" CHECK (
        ("payment_method" = 'GCASH' AND "cash_received_centavos" IS NULL) OR
        ("payment_method" = 'CASH' AND "cash_received_centavos" IS NOT NULL AND "cash_received_centavos" >= "total_centavos")
    ),
    CONSTRAINT "ck_orders_change" CHECK ("change_centavos" IS NULL OR "change_centavos" >= 0),
    CONSTRAINT "ck_orders_void" CHECK (
        ("status" = 'PAID' AND "voided_at" IS NULL) OR
        ("status" = 'VOIDED' AND "voided_at" IS NOT NULL AND "void_reason" IS NOT NULL)
    )
);
CREATE UNIQUE INDEX "orders_order_no_key" ON "orders"("order_no");
CREATE INDEX "idx_orders_created_client" ON "orders"("created_at_client");
CREATE INDEX "idx_orders_status_created" ON "orders"("status", "created_at_client");

CREATE TABLE "order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "product_name" VARCHAR(120) NOT NULL,
    "size" VARCHAR(8) NOT NULL,
    "unit_price_centavos" INTEGER NOT NULL,
    "qty" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_order_items_price" CHECK ("unit_price_centavos" BETWEEN 0 AND 10000000),
    CONSTRAINT "ck_order_items_qty" CHECK ("qty" BETWEEN 1 AND 100)
);
CREATE INDEX "idx_order_items_order_id" ON "order_items"("order_id");
CREATE INDEX "idx_order_items_variant_id" ON "order_items"("variant_id");

CREATE TABLE "order_item_addons" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_item_id" UUID NOT NULL,
    "addon_id" UUID NOT NULL,
    "addon_name" VARCHAR(120) NOT NULL,
    "price_centavos" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "order_item_addons_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_oia_price" CHECK ("price_centavos" BETWEEN 0 AND 10000000)
);
CREATE UNIQUE INDEX "uq_oia_item_addon" ON "order_item_addons"("order_item_id", "addon_id");
CREATE INDEX "idx_oia_addon_id" ON "order_item_addons"("addon_id");

ALTER TABLE "order_items" ADD CONSTRAINT "fk_order_items_order_id" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "fk_order_items_variant_id" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_item_addons" ADD CONSTRAINT "fk_oia_order_item_id" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_item_addons" ADD CONSTRAINT "fk_oia_addon_id" FOREIGN KEY ("addon_id") REFERENCES "addons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
