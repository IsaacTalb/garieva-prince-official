-- Sharing a standalone profile is a new, explicit opt-in. The legacy
-- visibility flag defaults to 1 and is retained for garment passports only.
ALTER TABLE users ADD COLUMN public_profile_enabled INTEGER NOT NULL DEFAULT 0
  CHECK (public_profile_enabled IN (0, 1));

-- A new URL is not automatically published when a member renames their handle.
CREATE TRIGGER reset_public_profile_on_username_change
AFTER UPDATE OF username ON users
FOR EACH ROW WHEN OLD.username IS NOT NEW.username AND OLD.public_profile_enabled = 1
BEGIN
  UPDATE users SET public_profile_enabled = 0 WHERE id = NEW.id;
END;
