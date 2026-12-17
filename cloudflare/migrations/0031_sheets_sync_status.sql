-- Only operational metadata, scoped to a hash of the configured destination.
CREATE TABLE sheets_sync_status (
  destination TEXT PRIMARY KEY NOT NULL,
  attempted_at INTEGER NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('manual', 'scheduled')),
  outcome TEXT NOT NULL CHECK(outcome IN ('pending','success','config','auth','tabs','capacity','write','limit','report')),
  succeeded_at INTEGER,
  success_source TEXT CHECK(success_source IN ('manual', 'scheduled')),
  covered_from TEXT,
  covered_to TEXT,
  receipt_days INTEGER CHECK(receipt_days BETWEEN 0 AND 90),
  tracking_orders INTEGER CHECK(tracking_orders BETWEEN 0 AND 5000)
);
