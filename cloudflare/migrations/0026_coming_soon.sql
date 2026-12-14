-- Keep the countdown editor separate from the live/media homepage cover.
CREATE TABLE homepage_coming_soon (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  settings_json TEXT NOT NULL CHECK (json_valid(settings_json)),
  published_json TEXT CHECK (published_json IS NULL OR json_valid(published_json)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Existing countdown settings become the initial published countdown without
-- changing existing media or live covers.
INSERT INTO homepage_coming_soon (id, settings_json, published_json)
SELECT 1, settings_json, settings_json FROM homepage_cover
WHERE json_valid(settings_json) AND json_extract(settings_json, '$.mode') = 'countdown';
UPDATE homepage_cover SET settings_json = '{"mode":"live"}'
WHERE json_valid(settings_json) AND json_extract(settings_json, '$.mode') = 'countdown';
