ALTER TABLE homepage_content ADD COLUMN text_alignment TEXT NOT NULL DEFAULT 'left'
  CHECK (text_alignment IN ('left','center','right'));
ALTER TABLE homepage_content ADD COLUMN background_color TEXT
  CHECK (background_color IS NULL OR background_color GLOB '#[0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]');
ALTER TABLE homepage_content ADD COLUMN text_color TEXT
  CHECK (text_color IS NULL OR text_color GLOB '#[0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]');
CREATE INDEX idx_homepage_content_media_url ON homepage_content(media_url) WHERE media_url IS NOT NULL;

CREATE TABLE site_media (
  id TEXT PRIMARY KEY NOT NULL,
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  media_type TEXT NOT NULL CHECK (media_type IN ('image','gif','video')),
  extension TEXT NOT NULL CHECK (extension IN ('webp','mp4','webm')),
  state TEXT NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','ready','failed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((media_type='video' AND extension IN ('mp4','webm')) OR (media_type IN ('image','gif') AND extension='webp'))
);
CREATE INDEX idx_site_media_actor_time ON site_media(actor_user_id,created_at);
