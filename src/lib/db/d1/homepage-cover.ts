import "server-only";
import { getDatabase } from "./client";
import { comingSoonSettingsSchema, defaultHomepageCover, homepageCoverSchema, type ComingSoonSettings, type HomepageCoverSettings } from "@/schemas/homepage-cover";

async function readBaseHomepageCover(): Promise<{ settings: HomepageCoverSettings; available: boolean; readAt: number }> {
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


export async function getComingSoonSettings() {
  const db = getDatabase();
  const [table] = await db`SELECT name FROM sqlite_master WHERE type='table' AND name='homepage_coming_soon'`;
  if (!table) return { available: false, draft: null };
  const [row] = await db`SELECT settings_json, published_json FROM homepage_coming_soon WHERE id=1`;
  if (!row) return { available: true, draft: null };
  try {
    const parsed = comingSoonSettingsSchema.safeParse(JSON.parse(String(row.settings_json)));
    const live = row.published_json ? comingSoonSettingsSchema.safeParse(JSON.parse(String(row.published_json))) : null;
    return { available: true, draft: parsed.success ? { settings: parsed.data, published: live?.success ? live.data : null } : null };
  } catch { return { available: true, draft: null }; }
}

export async function getHomepageCover() {
  const base = await readBaseHomepageCover();
  const comingSoon = await getComingSoonSettings().catch(() => ({ available: false, draft: null }));
  return { ...base,
    fallbackSettings: base.settings.mode === "countdown" ? defaultHomepageCover : base.settings,
    settings: comingSoon.draft?.published ?? base.settings,
    comingSoon,
  };
}

export async function writeComingSoonSettings(settings: ComingSoonSettings, publish: boolean) {
  const db = getDatabase();
  const json = JSON.stringify(settings);
  await db`
    INSERT INTO homepage_coming_soon (id, settings_json, published_json) VALUES (1, ${json}, ${publish ? json : null})
    ON CONFLICT(id) DO UPDATE SET settings_json=excluded.settings_json, published_json=COALESCE(excluded.published_json, homepage_coming_soon.published_json), updated_at=datetime('now')
  `;
}

export async function stopComingSoonSettings(remove: boolean) {
  const db = getDatabase();
  if (remove) {
    await db`DELETE FROM homepage_coming_soon WHERE id=1`;
  } else {
    await db`UPDATE homepage_coming_soon SET published_json=NULL, updated_at=datetime('now') WHERE id=1`;
  }
}
