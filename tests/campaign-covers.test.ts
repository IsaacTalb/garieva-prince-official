import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { campaignCoverSchema, isCampaignCoverOnPublicCdn } from "../src/schemas/campaign-cover";

test("campaign cover media and focal points validate; signed and off-CDN media are rejected", () => {
  const base = "https://cdn.example.com/public";
  const cover = { media_type: "video", media_url: base + "/drop.mp4", alt_text: "Drop preview", focal_x: 0, focal_y: 100 };
  assert.equal(campaignCoverSchema.safeParse(cover).success, true);
  for (const focal_y of [-1, 101, 50.5]) assert.equal(campaignCoverSchema.safeParse({ ...cover, focal_y }).success, false);
  assert.equal(campaignCoverSchema.safeParse({ ...cover, media_url: cover.media_url + "?signature=secret" }).success, false);
  assert.equal(isCampaignCoverOnPublicCdn(cover.media_url, base), true);
  for (const asset of ["https://cdn.example.com/private/file.mp4", "https://cdn.example.com/public%2ffile.mp4", "https://cdn.example.com.evil.invalid/public/drop.mp4"]) {
    assert.equal(isCampaignCoverOnPublicCdn(asset, base), false);
  }
});

test("campaign drafts remain separate from public covers and enforce bounded authenticated ownership", async () => {
  const initialize = createRequire(import.meta.url)("sql.js/dist/sql-wasm-inline.js");
  const SQL = await initialize();
  const db = new SQL.Database();
  try {
    db.exec(`PRAGMA foreign_keys=ON;
      CREATE TABLE collections(id TEXT PRIMARY KEY);
      CREATE TABLE drops(id TEXT PRIMARY KEY);
      CREATE TABLE users(id TEXT PRIMARY KEY);
      INSERT INTO collections VALUES ('campaign');
      INSERT INTO drops VALUES ('drop');
      INSERT INTO users VALUES ('staff');`);
    db.exec(await readFile("cloudflare/migrations/0023_campaign_covers.sql", "utf8"));
    const stage = `INSERT INTO campaign_cover_drafts
      (id,collection_id,drop_id,actor_user_id,object_key,content_type,byte_length,state) VALUES (?,?,?,?,?,?,?,?)`;
    db.run(stage, ["draft", "campaign", null, "staff", "cms-campaign-private/a", "video/mp4", 500, "ready"]);
    assert.deepEqual(db.exec("SELECT * FROM campaign_covers"), []);
    assert.throws(() => db.run(stage, ["both", "campaign", "drop", "staff", "bad", "image/png", 500, "ready"]), /CHECK/i);
    assert.throws(() => db.run(stage, ["large", null, "drop", "staff", "bad", "image/png", 5242881, "ready"]), /CHECK/i);
    assert.throws(() => db.run(stage, ["other", "campaign", null, "missing", "bad", "image/png", 500, "ready"]), /FOREIGN KEY/i);
    assert.equal(campaignCoverSchema.safeParse({
      media_type: "video", media_url: "/api/admin/campaign-cover/draft?asset=draft", alt_text: null, focal_x: 50, focal_y: 50,
    }).success, false);
  } finally {
    db.close();
  }
});
