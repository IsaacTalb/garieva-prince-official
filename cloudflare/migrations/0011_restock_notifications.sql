DROP VIEW IF EXISTS v_order_payment_status;
CREATE VIEW v_order_payment_status AS
SELECT
  orders.id AS order_id,
  orders.customer_name,
  orders.status AS order_status,
  orders.total_amount,
  COALESCE(payments.status, orders.payment_status) AS payment_status,
  approvals.approved_at,
  approvals.notes
FROM orders
LEFT JOIN payments ON payments.order_id = orders.id
LEFT JOIN payment_approvals AS approvals ON approvals.order_id = orders.id;

ALTER TABLE restock_subscriptions RENAME TO restock_subscriptions_legacy;

CREATE TABLE restock_subscriptions (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  variant_id TEXT,
  variant_key TEXT NOT NULL,
  user_id TEXT,
  email TEXT NOT NULL,
  email_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'notified', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  notified_at TEXT,
  UNIQUE (product_id, variant_key, email_key)
);

INSERT INTO restock_subscriptions (
  id, product_id, variant_id, variant_key, user_id, email, email_key,
  status, created_at, notified_at
)
SELECT
  subscription.id,
  subscription.product_id,
  subscription.variant_id,
  COALESCE(subscription.variant_id, ''),
  subscription.user_id,
  lower(subscription.email),
  lower(subscription.email),
  subscription.status,
  subscription.created_at,
  subscription.notified_at
FROM restock_subscriptions_legacy AS subscription
WHERE subscription.id = (
  SELECT newer.id
  FROM restock_subscriptions_legacy AS newer
  WHERE newer.product_id = subscription.product_id
    AND COALESCE(newer.variant_id, '') = COALESCE(subscription.variant_id, '')
    AND lower(newer.email) = lower(subscription.email)
  ORDER BY datetime(newer.created_at) DESC, newer.id DESC
  LIMIT 1
);

DROP TABLE restock_subscriptions_legacy;

CREATE INDEX idx_subscriptions_product
  ON restock_subscriptions(product_id, variant_key, status);
CREATE INDEX idx_subscriptions_user
  ON restock_subscriptions(user_id, status);

CREATE TABLE restock_notification_jobs (
  id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL
    REFERENCES restock_subscriptions(id) ON DELETE CASCADE,
  stock_event_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  variant_id TEXT,
  email TEXT NOT NULL,
  product_name TEXT NOT NULL,
  product_slug TEXT NOT NULL,
  variant_label TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'cancelled')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_attempt_at TEXT NOT NULL DEFAULT (datetime('now')),
  lease_token TEXT,
  lease_expires_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  sent_at TEXT,
  UNIQUE (subscription_id, stock_event_id)
);
CREATE INDEX idx_restock_jobs_due
  ON restock_notification_jobs(status, next_attempt_at, created_at);

CREATE TRIGGER enqueue_product_restock_notifications
AFTER UPDATE OF stock ON products
WHEN OLD.stock = 0 AND NEW.stock > 0
  AND NEW.is_active = 1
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
    NULL,
    subscription.email,
    product.name,
    product.slug,
    NULL
  FROM restock_subscriptions AS subscription
  JOIN products AS product ON product.id = subscription.product_id
  WHERE subscription.product_id = NEW.id
    AND subscription.variant_key = ''
    AND subscription.status = 'active';
END;

CREATE TRIGGER enqueue_variant_restock_notifications
AFTER UPDATE OF stock ON product_variants
WHEN OLD.stock = 0 AND NEW.stock > 0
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
