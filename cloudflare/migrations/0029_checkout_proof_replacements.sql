-- A reviewer can ask for a new screenshot without changing payment status.
ALTER TABLE checkout_payment_proofs ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1);
ALTER TABLE checkout_payment_proofs ADD COLUMN replacement_requested_at TEXT;
ALTER TABLE checkout_payment_proofs ADD COLUMN replacement_reason TEXT
  CHECK (replacement_reason IN ('unreadable', 'wrong_receipt', 'missing_details'));

-- Old proof metadata stays private and immutable after replacement.
CREATE TABLE checkout_payment_proof_history (
  order_id TEXT NOT NULL REFERENCES checkout_orders(order_id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  object_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  byte_length INTEGER NOT NULL CHECK (byte_length BETWEEN 1 AND 5242880),
  submitted_at TEXT NOT NULL,
  replacement_requested_at TEXT NOT NULL,
  replacement_reason TEXT NOT NULL CHECK (replacement_reason IN ('unreadable', 'wrong_receipt', 'missing_details')),
  PRIMARY KEY (order_id, revision)
);
