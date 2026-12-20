-- MIG-4: users TBL-1 with IDX-1, settings TBL-12 (Doc 4).

CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "username" VARCHAR(32) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "must_change_password" BOOLEAN NOT NULL DEFAULT true,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_users_username" CHECK ("username" ~ '^[a-z0-9_.-]{3,32}$'),
    CONSTRAINT "ck_users_failed" CHECK ("failed_attempts" >= 0)
);
-- CON-1: unique regardless of case.
CREATE UNIQUE INDEX "uq_users_username" ON "users"(lower("username"));

CREATE TABLE "settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "shop_name" VARCHAR(120) NOT NULL DEFAULT 'Lelelemon',
    "gcash_qr" BYTEA,
    "gcash_qr_mime" VARCHAR(32),
    "catalog_version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_settings_singleton" CHECK ("id" = 1),
    CONSTRAINT "ck_settings_version" CHECK ("catalog_version" > 0),
    CONSTRAINT "ck_settings_qr_size" CHECK ("gcash_qr" IS NULL OR octet_length("gcash_qr") <= 204800)
);

ALTER TABLE "stock_movements" ADD CONSTRAINT "fk_movements_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
