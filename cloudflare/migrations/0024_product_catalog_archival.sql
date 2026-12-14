-- Removing a product from the catalog must not erase its order or ownership history.
ALTER TABLE products ADD COLUMN catalog_removed_at TEXT;

CREATE INDEX IF NOT EXISTS idx_order_items_product ON order_items(product_id);
