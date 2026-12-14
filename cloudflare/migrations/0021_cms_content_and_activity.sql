-- D1 Migration 0021 - Additive CMS data for product assets, homepage blocks and activity.
CREATE TABLE product_images (
  id TEXT NOT NULL PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  media_type TEXT NOT NULL CHECK (media_type IN ('image','video','gif')),
  url TEXT NOT NULL,
  thumbnail_url TEXT,
  alt_text TEXT,
  color_variant TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_product_images_order ON product_images(product_id, sort_order, created_at, id);

CREATE TABLE homepage_content (
  id TEXT NOT NULL PRIMARY KEY,
  section TEXT NOT NULL CHECK (section IN ('hero','announcement_bar','promo_banner')),
  headline TEXT,
  subheadline TEXT,
  media_type TEXT CHECK (media_type IN ('image','video','gif')),
  media_url TEXT,
  cta_label TEXT,
  cta_href TEXT,
  theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('light','dark')),
  starts_at TEXT CHECK (starts_at IS NULL OR julianday(starts_at) IS NOT NULL),
  ends_at TEXT CHECK (ends_at IS NULL OR julianday(ends_at) IS NOT NULL),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (starts_at IS NULL OR ends_at IS NULL OR julianday(starts_at) <= julianday(ends_at))
);
CREATE INDEX idx_homepage_content_section_order ON homepage_content(section, sort_order, id);
CREATE INDEX idx_homepage_content_active_order ON homepage_content(is_active, sort_order, id);

-- Keep a durable attribution even when an admin role is removed.
CREATE TABLE admin_activity_log (
  id TEXT NOT NULL PRIMARY KEY,
  admin_user_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK (action IN ('created','updated','deleted')),
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now'))
);
CREATE INDEX idx_admin_activity_created ON admin_activity_log(created_at DESC, id DESC);
CREATE INDEX idx_admin_activity_actor ON admin_activity_log(admin_user_id, created_at DESC, id DESC);
CREATE INDEX idx_admin_activity_entity ON admin_activity_log(entity_type, entity_id, created_at DESC, id DESC);
