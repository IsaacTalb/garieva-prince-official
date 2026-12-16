-- New orders have a structured delivery city. Legacy payment notes stay intact.
ALTER TABLE checkout_orders ADD COLUMN delivery_city TEXT
  CHECK (delivery_city IN ('yangon', 'mandalay', 'other'));

-- Proof images belong in the private R2 bucket. D1 stores only their metadata.
CREATE TABLE checkout_payment_proofs (
  order_id TEXT PRIMARY KEY REFERENCES checkout_orders(order_id) ON DELETE CASCADE,
  object_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  byte_length INTEGER NOT NULL CHECK (byte_length BETWEEN 1 AND 5242880),
  submitted_at TEXT NOT NULL DEFAULT (datetime('now'))
);
