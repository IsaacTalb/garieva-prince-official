-- A deposit is not evidence that the merchandise balance was collected.
-- Retain original payment, balance, and transaction records; track cash separately.
CREATE TABLE checkout_cod_settlements (
  order_id TEXT PRIMARY KEY NOT NULL REFERENCES checkout_orders(order_id),
  receipt_reference TEXT NOT NULL UNIQUE,
  merchandise_amount INTEGER NOT NULL CHECK (merchandise_amount > 0),
  shipping_amount INTEGER NOT NULL CHECK (shipping_amount >= 0),
  recorded_by TEXT NOT NULL REFERENCES users(id),
  recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE VIEW checkout_unsettled_cod AS
SELECT o.id AS order_id
FROM orders o
JOIN payments p ON p.order_id=o.id AND p.method='cod'
LEFT JOIN checkout_orders c ON c.order_id=o.id
WHERE MAX(COALESCE(c.balance_due,0), o.total_amount - p.amount) > 0
  AND NOT EXISTS (
    SELECT 1 FROM checkout_cod_settlements s WHERE s.order_id=o.id
      AND s.merchandise_amount >= MAX(COALESCE(c.balance_due,0), o.total_amount - p.amount)
  );
