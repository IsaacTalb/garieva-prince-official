import "server-only";
import { getDatabase } from "@/lib/db/d1/client";
import { sendOtpWithTemplate } from "@/lib/email/brevo";
import { consumeOtpChallenge, storeOtpChallenge } from "./otp-challenge";

/**
 * OTP Service - Custom Passwordless Authentication
 * 
 * Handles 6-digit OTP generation, hashing, storage in D1, and verification.
 * Uses Brevo for email delivery (6-digit code).
 */

// Security constants
const OTP_LENGTH = 6;
const DEFAULT_OTP_TTL_SECONDS = parseInt(process.env.AUTH_OTP_TTL_SECONDS ?? "600", 10); // 10 minutes default
const INVALID_CODE = "Invalid or expired verification code. Request a new code if needed.";

export class OtpCooldownError extends Error {}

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
  const emailVerified = await consumeOtpChallenge(getDatabase(), {
    email,
    purpose,
    codeHash: await hashOtp(code),
  });
  return emailVerified
    ? { verified: true, email }
    : { verified: false, error: INVALID_CODE };
}

async function createAndSendOtp({
  email,
  purpose,
  name,
}: {
  email: string;
  purpose: "sign_in" | "sign_up";
  name?: string | null;
}): Promise<void> {
  const code = generateOtpCode();
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + DEFAULT_OTP_TTL_SECONDS * 1000).toISOString();
  const stored = await storeOtpChallenge(getDatabase(), {
    id, email, purpose, expiresAt, codeHash: await hashOtp(code),
  });
  if (!stored) throw new OtpCooldownError();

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
        WHERE id = ${id} AND consumed_at IS NULL
      `;
    } catch (cleanupError) {
      throw new AggregateError(
        [sendError, cleanupError],
        "OTP delivery failed and the pending code could not be invalidated.",
      );
    }
    throw sendError;
  }

}

/**
 * Create and send OTP via Brevo for sign-in (user already exists)
 */
export async function sendSignInOtp(input: { email: string; name?: string | null }) {
  return createAndSendOtp({ ...input, purpose: "sign_in" });
}

/** Send an OTP for email verification and registration. */
export async function sendSignUpOtp(input: { email: string; name?: string | null }) {
  return createAndSendOtp({ ...input, purpose: "sign_up" });
}
