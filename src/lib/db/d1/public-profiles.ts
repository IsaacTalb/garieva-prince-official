import "server-only";
import { publicUsernamePattern } from "@/lib/account/public-profile-path";
import type { getDatabase } from "./client";

type DatabaseClient = ReturnType<typeof getDatabase>;

function isMissingConsentColumn(error: unknown) {
  return error instanceof Error && /no such column: (?:[\w]+\.)?public_profile_enabled\b/i.test(error.message);
}

function socialLink(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export async function getPublicProfile(username: string, db: DatabaseClient) {
  if (!publicUsernamePattern.test(username)) return null;
  try {
    const [row] = await db`
      SELECT username, name, bio,
        CASE WHEN show_instagram = 1 THEN instagram_url END AS instagram,
        CASE WHEN show_facebook = 1 THEN facebook_url END AS facebook,
        CASE WHEN show_tiktok = 1 THEN tiktok_url END AS tiktok,
        CASE WHEN show_telegram = 1 THEN telegram_url END AS telegram
      FROM users WHERE username = ${username} AND public_profile_enabled = 1
      LIMIT 1
    `;
    if (!row) return null;
    const name: string = typeof row.name === "string" && row.name.trim() ? row.name : username;
    return {
      username,
      name,
      bio: typeof row.bio === "string" ? row.bio : null,
      socials: (["instagram", "facebook", "tiktok", "telegram"] as const).flatMap((name) => {
        const url = socialLink(row[name]);
        return url ? [{ name, url }] : [];
      }),
    };
  } catch (error) {
    // Main can deploy before the reviewed migration is applied. Fail closed.
    if (isMissingConsentColumn(error)) return null;
    throw error;
  }
}

function consent(row: Record<string, unknown>) {
  return {
    enabled: row.public_profile_enabled === 1,
    username: typeof row.username === "string" && publicUsernamePattern.test(row.username) ? row.username : null,
  };
}

export async function getPublicProfileConsent(userId: string, db: DatabaseClient) {
  try {
    const [row] = await db`SELECT username, public_profile_enabled FROM users WHERE id = ${userId}`;
    return row ? consent(row) : null;
  } catch (error) {
    if (isMissingConsentColumn(error)) return null;
    throw error;
  }
}

export async function savePublicProfileConsent(
  userId: string,
  input: { enabled: boolean; username: string | null },
  db: DatabaseClient,
) {
  if (input.enabled && (!input.username || !publicUsernamePattern.test(input.username))) return null;
  const [row] = await db`UPDATE users SET public_profile_enabled = ${Number(input.enabled)},
      updated_at = datetime('now')
    WHERE id = ${userId} AND (${Number(input.enabled)} = 0 OR username = ${input.username})
    RETURNING username, public_profile_enabled`;
  return row ? consent(row) : null;
}
