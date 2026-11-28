import "server-only";
import { getDatabase } from "@/lib/db/d1/client";
import { sendOtpWithTemplate } from "@/lib/email/brevo";

/**
 * OTP Service - Custom Passwordless Authentication
 * 
 * Handles 6-digit OTP generation, hashing, storage in D1, and verification.
 * Uses Brevo for email delivery (6-digit code).
 */

// Security constants
const OTP_LENGTH = 6;
const DEFAULT_OTP_TTL_SECONDS = parseInt(process.env.AUTH_OTP_TTL_SECONDS ?? "600", 10); // 10 minutes default
const MAX_ATTEMPTS = 5;

/**
 * Generate a random 6-digit OTP code (cryptographically secure)
 */
function generateOtpCode(): string {
  const random = new Uint32Array(1);
  crypto.getRandomValues(random);
  return String(random[0] % 1_000_000).padStart(OTP_LENGTH, "0");
}

/**
 * Hash OTP code before storage (prevents plaintext in database)
 */
async function hashOtp(code: string): Promise<string> {
  const pepper = process.env.AUTH_OTP_PEPPER;
  if (!pepper || pepper.length < 32) {
    throw new Error("AUTH_OTP_PEPPER must be configured with at least 32 characters");
  }
  
  const encoder = new TextEncoder();
  const normalizedCode = code.toLowerCase();
  const digest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(`${normalizedCode}:${pepper}`),
  );
  return Array.from(new Uint8Array(digest), (byte) => 
    byte.toString(16).padStart(2, "0")
  ).join("");
}

/**
 * Verify hashed OTP code against stored hash
 */
async function verifyOtpHash(code: string, storedHash: string): Promise<boolean> {
  const hashed = await hashOtp(code);
  return hashed === storedHash;
}

type EmailVerificationCode = {
  id: string;
  email: string;
  code_hash: string;
  purpose: "sign_in" | "sign_up" | "change_email";
  expires_at: string;
  consumed_at: string | null;
  attempt_count: number;
  created_at: string;
};

/**
 * Clean up expired OTP codes for rate limiting before creating new one
 */
async function cleanupExpiredOtps(
  email: string,
  purpose: "sign_in" | "sign_up" | "change_email"
): Promise<void> {
  const db = getDatabase();
  
  // Delete expired consumed codes
  await db`
    DELETE FROM email_verification_codes 
    WHERE email = ${email} AND expires_at < datetime('now') AND consumed_at IS NOT NULL
  `;
  
  // Clean up codes that have been attempted too many times (reset attempts)
  const ttlModifier = `+${DEFAULT_OTP_TTL_SECONDS} seconds`;
  await db`
    UPDATE email_verification_codes 
    SET consumed_at = datetime('now'), attempt_count = 0, expires_at = datetime('now', ${ttlModifier})
    WHERE email = ${email} AND purpose = ${purpose} AND attempt_count >= ${MAX_ATTEMPTS - 1}
  `;
}

/**
 * Create an OTP challenge and retain its plaintext code only for email delivery.
 */
async function createOtpChallenge({
  email,
  purpose,
  ttlSeconds = DEFAULT_OTP_TTL_SECONDS,
}: {
  email: string;
  purpose: "sign_in" | "sign_up" | "change_email";
  ttlSeconds?: number;
}): Promise<{ record: EmailVerificationCode; code: string }> {
  const db = getDatabase();
  
  await cleanupExpiredOtps(email, purpose);
  
  const code = generateOtpCode();
  const hash = await hashOtp(code);
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  
  await db`
    INSERT INTO email_verification_codes
      (id, email, code_hash, purpose, expires_at, created_at)
    VALUES (${id}, ${email}, ${hash}, ${purpose}, ${expiresAt}, datetime('now'))
    ON CONFLICT(email) DO UPDATE SET
      id = excluded.id,
      code_hash = excluded.code_hash,
      purpose = excluded.purpose,
      expires_at = excluded.expires_at,
      consumed_at = NULL,
      attempt_count = 0,
      created_at = excluded.created_at
  `;

  return {
    code,
    record: {
      id,
      email,
      code_hash: hash,
      purpose,
      expires_at: expiresAt,
      consumed_at: null,
      attempt_count: 0,
      created_at: new Date().toISOString(),
    },
  };
}

/**
 * Create a new OTP record in D1 without sending it.
 */
export async function createOtpRecord(input: {
  email: string;
  purpose: "sign_in" | "sign_up" | "change_email";
  ttlSeconds?: number;
}): Promise<EmailVerificationCode> {
  const { record } = await createOtpChallenge(input);
  return record;
}

/**
 * Verify an OTP code and mark as consumed if valid
 */
export async function verifyOtp({
  purpose,
  code,
  email,
}: {
  purpose: "sign_in" | "sign_up" | "change_email";
  code: string;
  email: string;
}): Promise<{ verified: true; email: string } | { verified: false; error: string }> {
  const db = getDatabase();
  
  const rows = await db`
    SELECT id, code_hash, attempt_count, email
    FROM email_verification_codes 
    WHERE LOWER(email) = LOWER(${email})
      AND purpose = ${purpose}
      AND consumed_at IS NULL
      AND expires_at > datetime('now')
    ORDER BY created_at DESC
    LIMIT 1
  `;
  if (!rows[0] || !rows[0].code_hash) {
    return { verified: false, error: "Code not found or expired" };
  }

  const codeRow = rows[0] as Pick<EmailVerificationCode, "id" | "code_hash" | "attempt_count"> & { email: string };

  if (codeRow.attempt_count >= MAX_ATTEMPTS) {
    return { verified: false, error: "Too many failed attempts. Please wait before trying again." };
  }

  const isHashValid = await verifyOtpHash(code, codeRow.code_hash);
  if (!isHashValid) {
    await db`UPDATE email_verification_codes SET attempt_count = attempt_count + 1 WHERE id = ${codeRow.id}`;
    return { verified: false, error: "Invalid code" };
  }

  await db`UPDATE email_verification_codes SET consumed_at = datetime('now') WHERE id = ${codeRow.id}`;
  return { verified: true, email: codeRow.email };
}

async function createAndSendOtp({
  email,
  purpose,
  name,
}: {
  email: string;
  purpose: "sign_in" | "sign_up";
  name?: string | null;
}): Promise<EmailVerificationCode> {
  const { record, code } = await createOtpChallenge({ email, purpose });

  try {
    await sendOtpWithTemplate({
      to: [{ email, name }],
      subject: "Your Garieva Prince Verification Code",
      code,
    });
  } catch (sendError) {
    try {
      const db = getDatabase();
      await db`
        UPDATE email_verification_codes
        SET consumed_at = datetime('now')
        WHERE id = ${record.id} AND consumed_at IS NULL
      `;
    } catch (cleanupError) {
      throw new AggregateError(
        [sendError, cleanupError],
        "OTP delivery failed and the pending code could not be invalidated.",
      );
    }
    throw sendError;
  }

  return record;
}

/**
 * Create and send OTP via Brevo for sign-in (user already exists)
 */
export async function sendSignInOtp({
  email,
  name,
}: {
  email: string;
  name?: string | null;
}): Promise<{ otpId: string }> {
  const otpRecord = await createAndSendOtp({
    email,
    purpose: "sign_in",
    name,
  });

  return { otpId: otpRecord.id };
}

/**
 * Create and send OTP via Brevo for sign-up (new user)
 */
export async function sendSignUpOtp({
  email,
  name,
}: {
  email: string;
  name?: string | null;
}): Promise<{ otpId: string }> {
  const otpRecord = await createAndSendOtp({
    email,
    purpose: "sign_up",
    name,
  });

  return { otpId: otpRecord.id };
}

/**
 * Request a new OTP (re-send) after waiting 1 second
 */
export async function resendOtp({
  email,
  purpose,
}: {
  email: string;
  purpose: "sign_in" | "sign_up";
}): Promise<EmailVerificationCode> {
  // Wait a bit between OTPs to prevent spam
  await new Promise(resolve => setTimeout(resolve, 1000));
  
  return createAndSendOtp({
    email,
    purpose,
  });
}

/**
 * Get OTP status for an email (for debugging/admin)
 */
export async function getOtpStatus(email: string): Promise<{
  codeHash?: string;
  expiresAt?: string;
  createdAt?: string;
  attemptCount?: number;
  consumedAt?: string | null;
} | null> {
  const db = getDatabase();
  
  const rows = await db`
    SELECT code_hash, expires_at, created_at, attempt_count, consumed_at
    FROM email_verification_codes 
    WHERE LOWER(email) = LOWER(${email})
    LIMIT 1
  `;
  
  if (!rows[0]) return null;
  
  return {
    codeHash: rows[0].code_hash as string, // For admin/debugging only
    expiresAt: rows[0].expires_at as string,
    createdAt: rows[0].created_at as string,
    attemptCount: rows[0].attempt_count as number,
    consumedAt: rows[0].consumed_at as string | null,
  };
}

/**
 * Clean up old OTP codes (housekeeping)
 */
