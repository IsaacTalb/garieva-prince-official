import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { consumeOtpChallenge, storeOtpChallenge } from "../src/lib/auth/otp-challenge";
import { browserFacingRequestOrigin, isCrossOriginWrite } from "../src/lib/auth/request-origin";
import { generateSessionToken, hashSessionToken, sessionCookieName } from "../src/lib/auth/session-token";

type Statement = {
  bind(values: (string | number)[]): void;
  step(): boolean;
  getAsObject(): Record<string, unknown>;
  free(): void;
};
type Database = { exec(query: string): unknown; prepare(query: string): Statement; close(): void };
const initializeSqlite = createRequire(import.meta.url)("sql.js/dist/sql-wasm-inline.js") as
  () => Promise<{ Database: new () => Database }>;

test("OTP cooldown, expiry, failed guesses, and single-use consumption are enforced in SQL", async () => {
  const Sqlite = await initializeSqlite();
  const sqlite = new Sqlite.Database();
  try {
    sqlite.exec(readFileSync("cloudflare/migrations/0001_core.sql", "utf8"));
    const db = async (parts: TemplateStringsArray, ...values: (string | number)[]) => {
      const statement = sqlite.prepare(parts.join("?"));
      try {
        statement.bind(values);
        const rows: Record<string, unknown>[] = [];
        while (statement.step()) rows.push(statement.getAsObject());
        return rows;
      } finally {
        statement.free();
      }
    };
    const base = {
      email: "fixture@example.invalid",
      codeHash: "fixture-code-digest",
      purpose: "sign_in" as const,
    };
    const challenge = { ...base, id: "new", expiresAt: new Date(Date.now() + 300_000).toISOString() };
    assert.equal(await storeOtpChallenge(db, challenge), true);
    assert.equal(await storeOtpChallenge(db, { ...challenge, purpose: "sign_up" }), false);
    assert.equal(await consumeOtpChallenge(db, { ...base, purpose: "sign_up" }), false);
    const wrong = { ...base, codeHash: "incorrect-digest" };
    await Promise.all(Array.from({ length: 8 }, () => consumeOtpChallenge(db, wrong)));
    const [attempts] = await db`SELECT attempt_count FROM email_verification_codes`;
    assert.equal(attempts.attempt_count, 5);
    assert.equal(await consumeOtpChallenge(db, base), false);

    sqlite.exec("UPDATE email_verification_codes SET created_at = datetime('now', '-61 seconds')");
    const expired = { ...challenge, expiresAt: new Date(Date.now() - 1000).toISOString() };
    assert.equal(await storeOtpChallenge(db, expired), true);
    assert.equal(await consumeOtpChallenge(db, base), false);

    sqlite.exec("UPDATE email_verification_codes SET created_at = datetime('now', '-61 seconds')");
    assert.equal(await storeOtpChallenge(db, challenge), true);
    const results = await Promise.all([consumeOtpChallenge(db, base), consumeOtpChallenge(db, base)]);
    assert.deepEqual(results, [true, false]);
  } finally {
    sqlite.close();
  }
});

test("session digest and legacy values are not accepted as opaque tokens", async () => {
  const fixtureSecret = "test-only-secret-at-least-32-characters";
  const token = generateSessionToken();
  assert.match(token, /^v2\.[0-9a-f]{64}$/);
  assert.notEqual(generateSessionToken(), token);
  const digest = await hashSessionToken(token, fixtureSecret);
  assert.match(digest ?? "", /^[0-9a-f]{64}$/);
  assert.equal(await hashSessionToken(digest!, fixtureSecret), null);
  assert.equal(sessionCookieName(true), "__Host-gp_session");
});

test("cross-origin and sibling-origin browser writes are rejected", () => {
  const origin = "https://shop.example.invalid";
  assert.equal(isCrossOriginWrite("POST", new Headers({ origin }), origin), false);
  assert.equal(isCrossOriginWrite("POST", new Headers({ origin: "null" }), origin), true);
  assert.equal(isCrossOriginWrite("PATCH", new Headers({ origin: "https://other.example.invalid" }), origin), true);
  assert.equal(isCrossOriginWrite("POST", new Headers({ "sec-fetch-site": "same-site" }), origin), true);
  assert.equal(isCrossOriginWrite("GET", new Headers({ "sec-fetch-site": "cross-site" }), origin), false);
});


test("route handlers handle Next loopback normalization without trusting another host or port", () => {
  const browser = new Headers({ host: "127.0.0.1:4207", origin: "http://127.0.0.1:4207", "sec-fetch-site": "same-origin" });
  assert.equal(browserFacingRequestOrigin("http://localhost:4207/api/checkout", browser), "http://127.0.0.1:4207");
  assert.equal(isCrossOriginWrite("POST", browser, browserFacingRequestOrigin("http://localhost:4207/api/checkout", browser)), false);
  assert.equal(isCrossOriginWrite("POST", browser, browserFacingRequestOrigin("http://localhost:4208/api/checkout", browser)), true);
  assert.equal(browserFacingRequestOrigin("https://www.example.test/api/checkout", browser), "https://www.example.test");
  assert.equal(browserFacingRequestOrigin("http://localhost:4207/api/checkout", new Headers({ host: "example.test:4207" })), "http://localhost:4207");
});
