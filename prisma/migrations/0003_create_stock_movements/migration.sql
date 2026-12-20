-- MIG-3: stock ledger TBL-11, IDX-11 to IDX-15 (Doc 4).
-- fk_movements_user_id is added in 0004 because users is created there.

CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ingredient_id" UUID NOT NULL,
    "qty_delta" DECIMAL(12,3) NOT NULL,
    "reason" VARCHAR(16) NOT NULL,
    "order_id" UUID,
    "note" VARCHAR(500),
    "user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_movements_delta" CHECK ("qty_delta" <> 0),
    CONSTRAINT "ck_movements_reason" CHECK ("reason" IN ('sale', 'stock_in', 'adjustment', 'void')),
    CONSTRAINT "ck_movements_order" CHECK (
        ("reason" IN ('sale', 'void') AND "order_id" IS NOT NULL) OR
        ("reason" IN ('stock_in', 'adjustment') AND "order_id" IS NULL)
    ),
    CONSTRAINT "ck_movements_user" CHECK ("reason" IN ('sale', 'void') OR "user_id" IS NOT NULL)
);
-- CON-8 / FAIL-1 / FAIL-7: one sale row and one void row per order and ingredient.
CREATE UNIQUE INDEX "uq_movements_order_ingredient_reason"
    ON "stock_movements"("order_id", "ingredient_id", "reason")
    WHERE "order_id" IS NOT NULL;
CREATE INDEX "idx_movements_ingredient_id" ON "stock_movements"("ingredient_id");
CREATE INDEX "idx_movements_order_id" ON "stock_movements"("order_id");
CREATE INDEX "idx_movements_created_at" ON "stock_movements"("created_at" DESC);
CREATE INDEX "idx_movements_user_id" ON "stock_movements"("user_id");

ALTER TABLE "stock_movements" ADD CONSTRAINT "fk_movements_ingredient_id" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "fk_movements_order_id" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
