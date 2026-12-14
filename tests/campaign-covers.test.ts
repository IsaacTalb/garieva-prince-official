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

test("same-origin drop covers are restricted to the assigned drop and exact asset path", async () => {
  const { ownedDropCoverKey, isValidCampaignMedia } = await import("../src/schemas/campaign-cover");
  const name = "11111111-1111-4111-a111-111111111111.webp";
  const path = `/media/drop-covers/drop-1/${name}`;
  assert.equal(ownedDropCoverKey(path, "drop-1"), `campaign/drops/drop-1/${name}`);
  assert.equal(isValidCampaignMedia(path, "drops", "drop-1"), true);
  assert.equal(isValidCampaignMedia(path, "drops", "drop-2"), false);
  assert.equal(isValidCampaignMedia(path, "collections", "drop-1"), false);
  for (const invalid of [path + "?sig=x", path + "#x", "/media/drop-covers/drop-1/../" + name, "/media/drop-covers/drop-1/%2f" + name, "//example.invalid" + path]) {
    assert.equal(ownedDropCoverKey(invalid, "drop-1"), null);
  }
  const cover = campaignCoverSchema.parse({ media_type: "image", media_url: path, alt_text: null, focal_x: 11, focal_y: 88 });
  assert.deepEqual([cover.focal_x, cover.focal_y], [11, 88]);
});

test("drop create and current cover editor call automatic attachment with distinct private fallback", async () => {
  const { readFileSync } = await import("node:fs");
  const create = readFileSync("src/components/admin/catalog-editor.tsx", "utf8");
  const queue = readFileSync("src/components/admin/catalog-create-asset-queue.ts", "utf8");
  const editor = readFileSync("src/components/admin/campaign-cover-editor.tsx", "utf8");
  const route = readFileSync("src/app/api/admin/campaign-cover/draft/route.ts", "utf8");
  assert.match(create, /publish: table === "drops"/);
  assert.match(queue, /table === "drops" && publish \? \{ attach: "1" \}/);
  assert.match(editor, /attach=1&x=\$\{cover.focal_x\}&y=\$\{cover.focal_y\}/);
  assert.match(route, /putPublicProductFile\(key, publicBytes, mime\)[\s\S]*saveCampaignCover\("drops"/);
  assert.match(route, /Private draft saved, but the drop cover was not attached[\s\S]*cover: null/);
});
