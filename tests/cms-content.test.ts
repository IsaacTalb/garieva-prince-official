import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { createActivityLogSchema } from "../src/schemas/activity-log";
import { createHomepageContentSchema } from "../src/schemas/homepage-content";
import { productImageInputSchema, productImageUpdateSchema } from "../src/schemas/product-images";

type Database = {
  exec(sql: string): Array<{ values: unknown[][] }>;
  run(sql: string, params?: (string | number | null)[]): void;
  close(): void;
};
const init = createRequire(import.meta.url)("sql.js/dist/sql-wasm-inline.js") as
  () => Promise<{ Database: new () => Database }>;

test("CMS schema replays on existing migrations, preserves legacy media, and enforces constraints", async () => {
  const SQL = await init();
  const db = new SQL.Database();
  try {
    const root = new URL("../cloudflare/migrations/", import.meta.url);
    const names = (await readdir(root)).filter((name) => name.endsWith(".sql")).sort();
    for (const name of names.filter((name) => name < "0021_")) {
      db.exec(await readFile(new URL(name, root), "utf8"));
    }
    db.exec("PRAGMA foreign_keys = ON");
    db.run("INSERT INTO users (id,email) VALUES ('admin-1','staff@example.test')");
    db.run("INSERT INTO products (id,name,slug,price) VALUES ('coat','Coat','coat',100)");
    db.run("INSERT INTO product_media (product_id,object_key) VALUES ('coat','legacy.webp')");
    for (const name of names.filter((name) => name >= "0021_")) {
      db.exec(await readFile(new URL(name, root), "utf8"));
    }
    assert.deepEqual(db.exec("SELECT object_key FROM product_media")[0].values, [["legacy.webp"]]);

    for (const type of ["image", "video", "gif"]) {
      db.run("INSERT INTO product_images (id,product_id,media_type,url) VALUES (?, 'coat', ?, '/asset')", [type, type]);
    }
    assert.deepEqual(db.exec("SELECT DISTINCT sort_order,is_primary FROM product_images")[0].values, [[0, 0]]);
    assert.throws(() => db.run("INSERT INTO product_images (id,product_id,media_type,url) VALUES ('bad','missing','image','/a')"), /FOREIGN KEY/i);
    assert.throws(() => db.run("UPDATE product_images SET is_primary=2 WHERE id='image'"), /CHECK/i);

    db.run("INSERT INTO homepage_content (id,section,headline) VALUES ('announcement','announcement_bar','New drop')");
    assert.deepEqual(db.exec("SELECT media_type,is_active,theme,sort_order FROM homepage_content")[0].values, [[null, 1, "dark", 0]]);
    assert.deepEqual(db.exec("SELECT text_alignment,background_color,text_color FROM homepage_content")[0].values, [["left", null, null]]);
    db.run("UPDATE homepage_content SET text_alignment='right', background_color='#FF0077', text_color='#001122'");
    assert.deepEqual(db.exec("SELECT text_alignment,background_color,text_color FROM homepage_content")[0].values, [["right", "#FF0077", "#001122"]]);
    assert.throws(() => db.run("UPDATE homepage_content SET text_alignment='justify'"), /CHECK/i);
    assert.throws(() => db.run("UPDATE homepage_content SET text_color='#12XX56'"), /CHECK/i);
    db.run("INSERT INTO site_media(id,actor_user_id,media_type,extension) VALUES ('media-1','admin-1','gif','webp')");
    assert.throws(() => db.run("UPDATE site_media SET extension='mp4' WHERE id='media-1'"), /CHECK/i);
    for (const [start, end] of [["bad", "2026-12-14 04:00:00"], ["2026-12-14 06:00:00", "2026-12-14 04:00:00"]]) {
      assert.throws(() => db.run("INSERT INTO homepage_content (id,section,starts_at,ends_at) VALUES ('bad','hero',?,?)", [start, end]), /CHECK/i);
    }
    db.run("INSERT INTO homepage_content (id,section,starts_at,ends_at) VALUES ('hero','hero','2026-12-14T12:00:00+08:00','2026-12-14 05:00:00')");
    assert.throws(() => db.run("UPDATE homepage_content SET ends_at='2026-12-14 03:59:00' WHERE id='hero'"), /CHECK/i);

    db.run("INSERT INTO admin_activity_log (id,admin_user_id,action,entity_type,entity_id,summary) VALUES ('log-1','admin-1','created','product_image','image','Added an image')");
    assert.throws(() => db.run("UPDATE admin_activity_log SET admin_user_id='missing' WHERE id='log-1'"), /FOREIGN KEY/i);
    assert.throws(() => db.run("UPDATE admin_activity_log SET action='downloaded' WHERE id='log-1'"), /CHECK/i);
  } finally {
    db.close();
  }
});

test("CMS validators preserve defaults, optional fields and safe URL/schedule constraints", () => {
  for (const type of ["image", "video", "gif"]) {
    const input = productImageInputSchema.parse({ product_id: "1", media_type: type, url: "/r2/file" });
    assert.equal(input.sort_order, 0);
    assert.equal(input.is_primary, false);
  }
  assert.equal(productImageInputSchema.safeParse({ product_id: "1", media_type: "image", url: "//untrusted.test/img" }).success, false);
  assert.equal(productImageUpdateSchema.safeParse({ thumbnail_url: null, is_primary: false }).success, true);
  assert.equal(createHomepageContentSchema.safeParse({ section: "announcement_bar", headline: "New drop" }).success, true);
  assert.equal(createHomepageContentSchema.safeParse({ section: "hero", cta_href: "javascript:alert(1)" }).success, false);
  assert.equal(createHomepageContentSchema.safeParse({
    section: "hero", starts_at: "2026-12-14T12:00:00+08:00", ends_at: "2026-12-14T03:59:00Z",
  }).success, false);
  assert.equal(createActivityLogSchema.safeParse({
    admin_user_id: "1", action: "created", entity_type: "product", entity_id: "p", summary: "  ",
  }).success, false);
});
