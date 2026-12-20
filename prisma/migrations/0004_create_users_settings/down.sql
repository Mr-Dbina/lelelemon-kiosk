-- Reverts MIG-4.
ALTER TABLE "stock_movements" DROP CONSTRAINT "fk_movements_user_id";
DROP TABLE "settings", "users";
