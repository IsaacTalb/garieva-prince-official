type OtpQuery = (
  parts: TemplateStringsArray,
  ...values: (string | number)[]
) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>;

type Challenge = {
  email: string;
  codeHash: string;
  purpose: "sign_in" | "sign_up" | "change_email";
};

const MAX_ATTEMPTS = 5;
export const RESEND_COOLDOWN_SECONDS = 60;

export async function storeOtpChallenge(
  db: OtpQuery,
  { id, email, codeHash, purpose, expiresAt }: Challenge & { id: string; expiresAt: string },
): Promise<boolean> {
  const rows = await db`
    INSERT INTO email_verification_codes
      (id, email, code_hash, purpose, expires_at, created_at)
    VALUES (${id}, ${email}, ${codeHash}, ${purpose}, ${expiresAt}, datetime('now'))
    ON CONFLICT(email) DO UPDATE SET
      id = excluded.id,
      code_hash = excluded.code_hash,
      purpose = excluded.purpose,
      expires_at = excluded.expires_at,
      consumed_at = NULL,
      attempt_count = 0,
      created_at = excluded.created_at
    WHERE julianday(email_verification_codes.created_at)
      <= julianday('now', ${`-${RESEND_COOLDOWN_SECONDS} seconds`})
    RETURNING id
  `;
  return rows.length === 1;
}

/** Compare, account for a failed guess, or consume the code in one D1 statement. */
export async function consumeOtpChallenge(
  db: OtpQuery,
  { email, codeHash, purpose }: Challenge,
): Promise<boolean> {
  const [row] = await db`
    UPDATE email_verification_codes
    SET consumed_at = CASE WHEN code_hash = ${codeHash} THEN datetime('now') ELSE NULL END,
        attempt_count = attempt_count + CASE WHEN code_hash = ${codeHash} THEN 0 ELSE 1 END
    WHERE email = ${email}
      AND purpose = ${purpose}
      AND consumed_at IS NULL
      AND julianday(expires_at) > julianday('now')
      AND attempt_count < ${MAX_ATTEMPTS}
    RETURNING consumed_at
  `;
  return Boolean(row?.consumed_at);
}
