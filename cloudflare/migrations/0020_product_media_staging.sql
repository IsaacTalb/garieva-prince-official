-- Private staging only; public product_media remains unchanged until reviewed publication.
CREATE TABLE product_media_staging (
 id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id), actor_user_id TEXT NOT NULL,
 object_key TEXT NOT NULL UNIQUE, content_type TEXT NOT NULL, byte_length INTEGER NOT NULL CHECK(byte_length>0 AND byte_length<=5242880),
 state TEXT NOT NULL CHECK(state IN ('reserved','ready','failed')),
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_media_stage_product ON product_media_staging(product_id, state);
CREATE INDEX idx_media_stage_actor_time ON product_media_staging(actor_user_id, created_at);
