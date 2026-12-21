-- MIG-7: the shop name is fixed ("Lelelemon") and no longer editable, so settings.shop_name goes.
ALTER TABLE "settings" DROP COLUMN "shop_name";
