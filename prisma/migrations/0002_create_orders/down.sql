-- Reverts MIG-2. Run only after 0003 is reverted.
DROP TABLE "order_item_addons", "order_items", "orders";
