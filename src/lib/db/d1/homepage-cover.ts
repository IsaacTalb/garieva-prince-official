import "server-only";
import { getDatabase } from "./client";
import { defaultHomepageCover, homepageCoverSchema, type HomepageCoverSettings } from "@/schemas/homepage-cover";

export async function getHomepageCover(): Promise<{ settings: HomepageCoverSettings; available: boolean; readAt: number }> {
  const db = getDatabase();
  const [table] = await db`
    SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'homepage_cover'
  `;
  const readAt = Date.now();
  if (!table) return { settings: defaultHomepageCover, available: false, readAt };

  const [row] = await db`SELECT settings_json FROM homepage_cover WHERE id = 1`;
  if (!row) return { settings: defaultHomepageCover, available: true, readAt };

  const parsed = homepageCoverSchema.safeParse(JSON.parse(String(row.settings_json)));
  return { settings: parsed.success ? parsed.data : defaultHomepageCover, available: true, readAt };
}

export async function saveHomepageCover(settings: HomepageCoverSettings) {
  const db = getDatabase();
  await db`
    INSERT INTO homepage_cover (id, settings_json) VALUES (1, ${JSON.stringify(settings)})
    ON CONFLICT(id) DO UPDATE SET settings_json = excluded.settings_json, updated_at = datetime('now')
  `;
}
