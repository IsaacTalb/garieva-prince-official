import "server-only";
import { getDatabase } from "@/lib/db/d1/client";

const ATTEMPT_LIMIT = 10;
const WINDOW_SECONDS = 15 * 60;

/** Check before issuing or consuming a code for password enrollment. */
export async function isPasswordStorageReady(): Promise<boolean> {
  const db = getDatabase();
  const [table] = await db`
    SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'account_passwords'
  `;
  return Boolean(table);
}

export async function reservePasswordAttempt(email: string) {
  const db = getDatabase();
  const [record] = await db`
    UPDATE account_passwords
    SET attempts = CASE
          WHEN window_started_at <= unixepoch() - ${WINDOW_SECONDS} THEN 1
          ELSE attempts + 1
        END,
        window_started_at = CASE
          WHEN window_started_at <= unixepoch() - ${WINDOW_SECONDS} THEN unixepoch()
          ELSE window_started_at
        END
    WHERE user_id = (
      SELECT id FROM users WHERE lower(email) = ${email}
        AND email_verified_at IS NOT NULL LIMIT 1
    )
      AND (attempts < ${ATTEMPT_LIMIT} OR window_started_at <= unixepoch() - ${WINDOW_SECONDS})
    RETURNING user_id, password_digest
  `;
  return record ? { userId: String(record.user_id), digest: String(record.password_digest) } : null;
}

/** Called after successful, single-use email verification. */
export async function registerPasswordAccount(
  email: string, name: string, phone: string | null, digest: string,
) {
  const db = getDatabase();
  const userId = crypto.randomUUID();
  const [created] = await db.batch([
    {
      query: `
        INSERT INTO users (id, email, email_verified_at, name, phone)
        SELECT ?, ?, datetime('now'), ?, ?
        WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = ?)
      `,
      params: [userId, email, name, phone, email],
    },
    {
      query: `
        INSERT INTO account_passwords (user_id, password_digest)
        SELECT id, ? FROM users WHERE id = ?
      `,
      params: [digest, userId],
    },
  ]);
  return created === 1 ? userId : null;
}

/** Called after successful, single-use email verification. Also enrolls existing OTP users. */
export async function resetAccountPassword(email: string, digest: string): Promise<boolean> {
  const db = getDatabase();
  const [user] = await db`SELECT id FROM users WHERE lower(email) = ${email} LIMIT 1`;
  if (!user) return false;

  const userId = String(user.id);
  await db.batch([
    {
      query: "UPDATE users SET email_verified_at = COALESCE(email_verified_at, datetime('now')) WHERE id = ?",
      params: [userId],
    },
    {
      query: `
        INSERT INTO account_passwords (user_id, password_digest)
        VALUES (?, ?)
        ON CONFLICT(user_id) DO UPDATE
          SET password_digest = excluded.password_digest, attempts = 0, window_started_at = 0
      `,
      params: [userId, digest],
    },
    {
      query: "UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL",
      params: [userId],
    },
  ]);
  return true;
}
