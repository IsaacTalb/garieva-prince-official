export const sessionTtlSeconds = 30 * 24 * 60 * 60;

export function sessionCookieName(secure: boolean): string {
  return secure ? "__Host-gp_session" : "gp_session";
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function generateSessionToken(): string {
  return `v2.${hex(crypto.getRandomValues(new Uint8Array(32)))}`;
}

export async function hashSessionToken(token: string, secret: string | undefined) {
  if (!/^v2\.[0-9a-f]{64}$/.test(token)) return null;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_SESSION_SECRET must be configured with at least 32 characters");
  }
  const encoded = new TextEncoder().encode(`${token}:${secret}`);
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoded)));
}
