-- D1 Migration 0023 - Optional published cover media and focal points for campaigns.
CREATE TABLE campaign_covers (
  id TEXT NOT NULL PRIMARY KEY,
  collection_id TEXT UNIQUE REFERENCES collections(id) ON DELETE CASCADE,
  drop_id TEXT UNIQUE REFERENCES drops(id) ON DELETE CASCADE,
  media_type TEXT NOT NULL CHECK (media_type IN ('image','video','gif')),
  media_url TEXT NOT NULL,
  alt_text TEXT,
  focal_x INTEGER NOT NULL DEFAULT 50 CHECK (focal_x BETWEEN 0 AND 100),
  focal_y INTEGER NOT NULL DEFAULT 50 CHECK (focal_y BETWEEN 0 AND 100),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((collection_id IS NULL) <> (drop_id IS NULL))
);

-- Uploads are private drafts and never implicitly replace a published cover.
CREATE TABLE campaign_cover_drafts (
  id TEXT NOT NULL PRIMARY KEY,
  collection_id TEXT REFERENCES collections(id) ON DELETE CASCADE,
  drop_id TEXT REFERENCES drops(id) ON DELETE CASCADE,
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  object_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL,
  byte_length INTEGER NOT NULL CHECK (byte_length BETWEEN 1 AND 5242880),
  state TEXT NOT NULL CHECK (state IN ('reserved','ready','failed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((collection_id IS NULL) <> (drop_id IS NULL))
);
CREATE INDEX idx_campaign_draft_collection ON campaign_cover_drafts(collection_id, state);
CREATE INDEX idx_campaign_draft_drop ON campaign_cover_drafts(drop_id, state);
CREATE INDEX idx_campaign_draft_actor ON campaign_cover_drafts(actor_user_id, created_at);
