import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { avatarUrl } from "../src/lib/account/avatar-path";
import { getPublicProfile, getPublicProfileConsent, savePublicProfileConsent } from "../src/lib/db/d1/public-profiles";
import type { getDatabase } from "../src/lib/db/d1/client";

type Value = string | number | null;
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
  DatabaseSync: new (name: string) => {
    exec(sql: string): void;
    prepare(sql: string): { all(...params: Value[]): Record<string, unknown>[] };
    close(): void;
  }
};

test("legacy and new accounts remain private until separate sharing consent; revocation and rename hide the page", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const db = ((parts: TemplateStringsArray, ...params: Value[]) =>
    Promise.resolve(sqlite.prepare(parts.join("?")).all(...params))) as ReturnType<typeof getDatabase>;
  try {
    sqlite.exec(readFileSync("cloudflare/migrations/0001_core.sql", "utf8"));
    const version = crypto.randomUUID();
    const managed = avatarUrl(version);
    await db`INSERT INTO users(id,email,name,username,phone,bio,avatar_url,instagram_url,facebook_url,tiktok_url,show_facebook)
      VALUES('member','private@example.test','Public Name','gp_member','090000000','Public bio',${managed},
        'https://social.example.test/member','https://hidden.example.test/member','javascript:alert(0)',0)`;
    assert.equal(await getPublicProfile("gp_member", db), null);
    assert.equal(await getPublicProfileConsent("member", db), null);
    sqlite.exec(readFileSync("cloudflare/migrations/0033_public_profile_pages.sql", "utf8"));
    await db`INSERT INTO users(id,email,username) VALUES('new-member','new@example.test','gp_new')`;
    assert.equal(await getPublicProfile("gp_member", db), null);
    assert.equal(await getPublicProfile("gp_new", db), null);
    assert.equal((await getPublicProfileConsent("member", db))?.enabled, false);
    assert.equal(await savePublicProfileConsent("member", { enabled: true, username: "gp_new" }, db), null);
    assert.ok(await savePublicProfileConsent("member", { enabled: true, username: "gp_member" }, db));
    assert.deepEqual(await getPublicProfile("gp_member", db), {
      username: "gp_member", name: "Public Name", bio: "Public bio",
      socials: [{ name: "instagram", url: "https://social.example.test/member" }],
    });
    await savePublicProfileConsent("member", { enabled: false, username: null }, db);
    assert.equal(await getPublicProfile("gp_member", db), null);
    await savePublicProfileConsent("member", { enabled: true, username: "gp_member" }, db);
    await db`UPDATE users SET username = 'gp_changed' WHERE id = 'member'`;
    assert.equal(await getPublicProfile("gp_member", db), null);
    assert.equal(await getPublicProfile("gp_changed", db), null);
  } finally {
    sqlite.close();
  }
});
