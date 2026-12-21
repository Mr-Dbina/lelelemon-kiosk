-- Reverts MIG-7.
ALTER TABLE "settings" ADD COLUMN "shop_name" VARCHAR(120) NOT NULL DEFAULT 'Lelelemon';
