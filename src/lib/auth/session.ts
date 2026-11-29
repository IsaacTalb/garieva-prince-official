import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getDatabase } from "@/lib/db/d1/client";
import { getUserById, hasAdminRole } from "@/lib/db/d1/users";
import { generateSessionToken, hashSessionToken, sessionCookieName, sessionTtlSeconds } from "./session-token";

export class AccessError extends Error {
  constructor(public readonly status: 401 | 403) {
    super(status === 401 ? "Sign in is required." : "Access denied.");
  }
}

/** Resolve the opaque cookie to an active D1 session once per render. */
const getSessionUser = cache(async () => {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName(process.env.NODE_ENV === "production"))?.value;
  if (!token) return null;
  const tokenHash = await hashSessionToken(token, process.env.AUTH_SESSION_SECRET);
  if (!tokenHash) return null;
  const db = getDatabase();
  const [session] = await db`
    SELECT user_id FROM sessions
    WHERE token_hash = ${tokenHash}
      AND revoked_at IS NULL
      AND julianday(expires_at) > julianday('now')
    LIMIT 1
  `;
  if (!session) return null;

  const user = await getUserById(String(session.user_id));
  if (!user) {
    await revokeSessionHash(tokenHash);
    return null;
  }
  return user;
});

export async function getCurrentUser() {
  const user = await getSessionUser();
  return user ? { ...user, admin: false } : null;
}

/**
 * Require authentication - redirect to login if not authenticated
 */
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) throw new AccessError(401);
  return user;
}

/**
 * Require admin access via D1 roles
 */
export async function requireAdmin() {
  // Session token must be validated first
  const session = await getCurrentSession();
  
  // Check for admin role in D1
  if (!session) throw new AccessError(401);
  if (!session.admin) throw new AccessError(403);
  
  return session;
}

/** Keep protected page data behind authorization even when a layout is reused. */
export async function requireAdminPage() {
  try {
    return await requireAdmin();
  } catch (error) {
    if (error instanceof AccessError) {
      if (error.status === 401) redirect("/account/sign-in?next=admin");
      notFound();
    }
    throw error;
  }
}

/**
 * Require authenticated user and redirect to account page
 */
export async function requirePageUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/account/sign-in");
  return user;
}

type SessionData = {
  id: string;
  email: string;
  display_name?: string | null;
  admin: boolean;
};

/**
 * Get current session (internal - for admin checks)
 */
const getCurrentSession = cache(async (): Promise<SessionData | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  return {
    id: user.id,
    email: user.email ?? "",
    display_name: user.display_name ?? undefined,
    admin: await hasAdminRole(user.id),
  };
});

/** Create a new session and return the opaque bearer for the cookie only. */
export function createAndSetSession(input: { userId: string }): Promise<string>;
export function createAndSetSession(input: { userId: string; passwordDigest: string }): Promise<string | null>;
export async function createAndSetSession({
  userId, passwordDigest,
}: { userId: string; passwordDigest?: string }): Promise<string | null> {
  const token = generateSessionToken();
  const tokenHash = await hashSessionToken(token, process.env.AUTH_SESSION_SECRET);
  if (!tokenHash) throw new Error("Could not generate a session token");
  const expiresAt = new Date(Date.now() + sessionTtlSeconds * 1000).toISOString();
  const sessionId = crypto.randomUUID();
  const db = getDatabase();

  if (passwordDigest !== undefined) {
    const [inserted] = await db`
      INSERT INTO sessions (id, user_id, token_hash, expires_at)
      SELECT ${sessionId}, user_id, ${tokenHash}, ${expiresAt} FROM account_passwords
      WHERE user_id = ${userId} AND password_digest = ${passwordDigest}
      RETURNING id
    `;
    return inserted ? token : null;
  }

  await db`
    INSERT INTO sessions (id, user_id, token_hash, expires_at)
    VALUES (${sessionId}, ${userId}, ${tokenHash}, ${expiresAt})
  `;
  return token;
}

export async function revokeSession(token: string): Promise<void> {
  const tokenHash = await hashSessionToken(token, process.env.AUTH_SESSION_SECRET);
  if (tokenHash) await revokeSessionHash(tokenHash);
}

async function revokeSessionHash(tokenHash: string): Promise<void> {
  const db = getDatabase();
  await db`
    UPDATE sessions SET revoked_at = datetime('now')
    WHERE token_hash = ${tokenHash} AND revoked_at IS NULL
  `;
}
