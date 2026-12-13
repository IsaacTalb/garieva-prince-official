import "server-only";
import { getDatabase } from "./client";
import { defaultHomepageCover, homepageCoverSchema, type HomepageCoverSettings } from "@/schemas/homepage-cover";

export async function getHomepageCover(): Promise<{ settings: HomepageCoverSettings; available: boolean; readAt: number }> {
  const db = getDatabase();
  const readAt = Date.now();
  let table;
  try {
    [table] = await db`
      SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'homepage_cover'
    `;
  } catch {
    return { settings: defaultHomepageCover, available: false, readAt };
  }
  if (!table) return { settings: defaultHomepageCover, available: false, readAt };

  let row: Record<string, unknown> | undefined;
  try {
    [row] = await db`SELECT settings_json FROM homepage_cover WHERE id = 1`;
  } catch {
    return { settings: defaultHomepageCover, available: false, readAt };
  }
  if (!row) return { settings: defaultHomepageCover, available: true, readAt };

  let stored: unknown = null;
  try {
    stored = JSON.parse(String(row.settings_json));
  } catch {
    stored = null;
  }
  const parsed = homepageCoverSchema.safeParse(stored);
  return { settings: parsed.success ? parsed.data : defaultHomepageCover, available: true, readAt };
}

export async function saveHomepageCover(settings: HomepageCoverSettings) {
  const db = getDatabase();
  await db`
    INSERT INTO homepage_cover (id, settings_json) VALUES (1, ${JSON.stringify(settings)})
    ON CONFLICT(id) DO UPDATE SET settings_json = excluded.settings_json, updated_at = datetime('now')
  `;
}
