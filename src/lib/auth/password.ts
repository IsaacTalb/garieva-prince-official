import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

import { MIN_PASSWORD_LENGTH, MAX_PASSWORD_LENGTH } from "./password-policy";
const parameters = { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
const hashPattern = /^scrypt-v1\$([0-9a-f]{32})\$([0-9a-f]{64})$/;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 32, parameters, (error, digest) => {
      if (error) reject(error);
      else resolve(digest);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new RangeError("Password length is outside the supported range.");
  }
  const salt = randomBytes(16);
  const digest = await derive(password, salt);
  return `scrypt-v1$${salt.toString("hex")}$${digest.toString("hex")}`;
}

export async function verifyPassword(password: string, storedDigest: string): Promise<boolean> {
  const match = hashPattern.exec(storedDigest);
  if (!match || password.length > MAX_PASSWORD_LENGTH) return false;

  const actual = await derive(password, Buffer.from(match[1], "hex"));
  return timingSafeEqual(actual, Buffer.from(match[2], "hex"));
}
