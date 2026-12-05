CREATE TABLE IF NOT EXISTS checkout_orders (
  order_id TEXT PRIMARY KEY REFERENCES orders(id),
  delivery_address TEXT NOT NULL,
  delivery_option TEXT NOT NULL,
  delivery_fee INTEGER NOT NULL CHECK (delivery_fee >= 0),
  payment_reference TEXT NOT NULL UNIQUE,
  payment_note TEXT NOT NULL,
  verified_transaction TEXT UNIQUE,
  balance_due INTEGER NOT NULL CHECK (balance_due >= 0),
  email_state TEXT NOT NULL DEFAULT 'pending'
    CHECK (email_state IN ('pending', 'sending', 'sent', 'failed'))
);

-- Existing orders retain their original behavior. New checkouts reserve stock
-- and verify the quoted price in the same transaction as their order records.
CREATE TRIGGER IF NOT EXISTS reserve_checkout_stock BEFORE INSERT ON order_items
WHEN EXISTS (SELECT 1 FROM checkout_orders WHERE order_id = NEW.order_id)
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM products p
    WHERE p.id = NEW.product_id AND p.is_active = 1
      AND (
        (NEW.variant_id IS NULL AND p.stock >= NEW.quantity AND p.price = NEW.unit_price
          AND NOT EXISTS (SELECT 1 FROM product_variants WHERE product_id = p.id))
        OR EXISTS (
          SELECT 1 FROM product_variants v
          WHERE v.id = NEW.variant_id AND v.product_id = p.id AND v.stock >= NEW.quantity
            AND COALESCE(v.price, p.price) = NEW.unit_price
        )
      )
  ) THEN RAISE(ABORT, 'checkout_stock_or_price_changed') END;

  UPDATE products SET stock = stock - NEW.quantity
    WHERE id = NEW.product_id AND NEW.variant_id IS NULL;
  UPDATE product_variants SET stock = stock - NEW.quantity
    WHERE id = NEW.variant_id AND product_id = NEW.product_id;

  SELECT CASE WHEN NEW.product_item_id IS NULL AND EXISTS (
    SELECT 1 FROM product_items item JOIN nfc_tags tag ON tag.product_item_id = item.id
    WHERE item.product_id = NEW.product_id AND item.variant_id IS NEW.variant_id
  ) THEN RAISE(ABORT, 'checkout_tagged_stock_unavailable') END;

  UPDATE product_items SET status = 'reserved', updated_at = datetime('now')
    WHERE id = NEW.product_item_id AND status = 'available';
END;

CREATE TRIGGER IF NOT EXISTS release_cancelled_checkout_stock AFTER UPDATE OF status ON orders
WHEN OLD.status = 'pending' AND NEW.status = 'cancelled'
  AND EXISTS (SELECT 1 FROM checkout_orders WHERE order_id = NEW.id)
BEGIN
  UPDATE products SET stock = stock + (
    SELECT SUM(quantity) FROM order_items WHERE order_id = NEW.id
      AND product_id = products.id AND variant_id IS NULL
  ) WHERE id IN (SELECT product_id FROM order_items WHERE order_id = NEW.id AND variant_id IS NULL);
  UPDATE product_variants SET stock = stock + (
    SELECT SUM(quantity) FROM order_items WHERE order_id = NEW.id AND variant_id = product_variants.id
  ) WHERE id IN (SELECT variant_id FROM order_items WHERE order_id = NEW.id);
  UPDATE product_items SET status = 'available', updated_at = datetime('now')
    WHERE status = 'reserved' AND id IN (SELECT product_item_id FROM order_items WHERE order_id = NEW.id);
END;
