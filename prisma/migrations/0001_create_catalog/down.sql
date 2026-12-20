-- Reverts MIG-1. Run only after 0002 and 0003 are reverted.
DROP TABLE "addons", "recipes", "ingredients", "product_variants", "products", "series";
