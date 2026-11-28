const encoder = new TextEncoder();

export async function createRestockUnsubscribeToken(
  subscriptionId: string,
  secret: string | undefined,
): Promise<string> {
  const key = await importSigningKey(secret);
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(subscriptionId),
  );
  return `${subscriptionId}.${toHex(new Uint8Array(signature))}`;
}

export async function readRestockUnsubscribeToken(
  token: string,
  secret: string | undefined,
): Promise<string | null> {
  const separator = token.lastIndexOf(".");
  if (separator <= 0) return null;

  const subscriptionId = token.slice(0, separator);
  const signature = fromHex(token.slice(separator + 1));
  if (!signature) return null;

  const key = await importSigningKey(secret);
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    new Uint8Array(signature),
    encoder.encode(subscriptionId),
  );
  return valid ? subscriptionId : null;
}

async function importSigningKey(secret: string | undefined): Promise<CryptoKey> {
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_SESSION_SECRET must be configured with at least 32 characters.");
  }
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(value: string): Uint8Array | null {
  if (!/^[a-f0-9]{64}$/i.test(value)) return null;
  return Uint8Array.from(
    value.match(/.{2}/g) ?? [],
    (byte) => Number.parseInt(byte, 16),
  );
}
