-- Per-product garment measurements. Existing inventory and variant fields are unchanged.
CREATE TABLE product_size_charts (
  product_id TEXT NOT NULL PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  unit TEXT NOT NULL CHECK (unit IN ('cm','in')),
  rows_json TEXT NOT NULL CHECK (json_valid(rows_json) AND json_type(rows_json) = 'array'),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
