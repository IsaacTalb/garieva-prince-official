CREATE TABLE IF NOT EXISTS product_media (
  id INTEGER PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  object_key TEXT NOT NULL,
  alt_text TEXT,
  position INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (product_id, object_key)
);
