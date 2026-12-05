ALTER TABLE product_variants
  ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1));

DROP TRIGGER IF EXISTS reserve_checkout_stock;

CREATE TRIGGER reserve_checkout_stock BEFORE INSERT ON order_items
WHEN EXISTS (SELECT 1 FROM checkout_orders WHERE order_id = NEW.order_id)
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM products p
    WHERE p.id = NEW.product_id AND p.is_active = 1
      AND (
        (NEW.variant_id IS NULL AND NOT EXISTS (SELECT 1 FROM product_variants WHERE product_id = p.id)
          AND p.stock >= NEW.quantity AND p.price = NEW.unit_price)
        OR EXISTS (
          SELECT 1 FROM product_variants v
          WHERE v.id = NEW.variant_id AND v.product_id = p.id AND v.is_active = 1
            AND v.stock >= NEW.quantity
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

DROP TRIGGER IF EXISTS enqueue_variant_restock_notifications;

CREATE TRIGGER enqueue_variant_restock_notifications
AFTER UPDATE OF stock ON product_variants
WHEN OLD.stock = 0 AND NEW.stock > 0 AND NEW.is_active = 1
BEGIN
  INSERT INTO restock_notification_jobs (
    id, subscription_id, stock_event_id, product_id, variant_id, email,
    product_name, product_slug, variant_label
  )
  SELECT
    lower(hex(randomblob(16))),
    subscription.id,
    lower(hex(randomblob(16))),
    product.id,
    variant.id,
    subscription.email,
    product.name,
    product.slug,
    trim(
      COALESCE(NULLIF(variant.color_name, ''), '') ||
      CASE
        WHEN NULLIF(variant.color_name, '') IS NOT NULL
          AND NULLIF(variant.size, '') IS NOT NULL THEN ' / Size '
        WHEN NULLIF(variant.size, '') IS NOT NULL THEN 'Size '
        ELSE ''
      END ||
      COALESCE(NULLIF(variant.size, ''), '')
    )
  FROM restock_subscriptions AS subscription
  JOIN products AS product ON product.id = subscription.product_id
  JOIN product_variants AS variant ON variant.id = subscription.variant_id
  WHERE subscription.product_id = NEW.product_id
    AND subscription.variant_id = NEW.id
    AND subscription.status = 'active'
    AND product.is_active = 1;
END;

CREATE TRIGGER cancel_hidden_variant_restock_notifications
AFTER UPDATE OF is_active ON product_variants
WHEN NEW.is_active = 0
BEGIN
  UPDATE restock_notification_jobs
  SET status = 'cancelled'
  WHERE variant_id = NEW.id
    AND status IN ('pending', 'processing');
END;
