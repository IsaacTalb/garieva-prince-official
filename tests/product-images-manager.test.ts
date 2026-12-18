import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { createRequire } from "node:module";
import {
  registerPublishedProductImageWith, reorderProductImagesWith, setPrimaryProductImageWith,
} from "../src/lib/admin/product-gallery-queries";
import {
  mediaMutation, canonicalPublicUrl, limitedBytes, maxProductAssetBytes, previewPath, validateAsset, resolveGalleryColor,
} from "../src/lib/admin/product-gallery-validation";

type Value = string | number | null;
type Statement = { bind(values: Value[]): void; step(): boolean; getAsObject(): Record<string, unknown>; free(): void };
type Database = { exec(sql: string): void; prepare(sql: string): Statement; close(): void };
const initializeSqlJs = createRequire(import.meta.url)("sql.js/dist/sql-wasm-inline.js") as () => Promise<{ Database: new () => Database }>;

test("gallery mutations scope primary and reorder to the current product", async () => {
  const SQL = await initializeSqlJs();
  const connection = new SQL.Database();
  const db = (parts: TemplateStringsArray, ...values: unknown[]) => {
    const statement = connection.prepare(parts.join("?"));
    const rows: Record<string, unknown>[] = [];
    try {
      statement.bind(values as Value[]);
      while (statement.step()) rows.push(statement.getAsObject());
      return rows;
    } finally { statement.free(); }
  };
  try {
    for (const name of readdirSync("cloudflare/migrations").sort()) {
      if (name.endsWith(".sql")) connection.exec(readFileSync(`cloudflare/migrations/${name}`, "utf8"));
    }
    void db`INSERT INTO products (id, name, slug, price) VALUES ('one', 'One', 'one', 0), ('two', 'Two', 'two', 0)`;
    void db`INSERT INTO product_images (id, product_id, media_type, url, is_primary)
      VALUES ('a','one','image','/a.jpg',1), ('b','one','video','/b.mp4',0), ('other','two','gif','/c.gif',1)`;
    const getImages = (id: string) => db`SELECT id, is_primary FROM product_images WHERE product_id=${id} ORDER BY sort_order,id`;
    assert.equal(await setPrimaryProductImageWith(db, "one", "other"), false);
    assert.deepEqual(getImages("one").filter((row) => row.is_primary).map((row) => row.id), ["a"]);
    assert.equal(await setPrimaryProductImageWith(db, "one", "b"), true);
    assert.deepEqual(getImages("one").filter((row) => row.is_primary).map((row) => row.id), ["b"]);
    assert.equal(getImages("two")[0].is_primary, 1);
    for (const ids of [["a"], ["a", "other"], ["a", "a"]]) assert.equal(await reorderProductImagesWith(db, "one", ids), false);
    assert.equal(await reorderProductImagesWith(db, "one", ["b", "a"]), true);
    assert.deepEqual(getImages("one").map((row) => row.id), ["b", "a"]);
    const input = { product_id: "one", media_type: "image" as const, url: "https://cdn.example.org/product/one/a.jpg" };
    assert.ok(await registerPublishedProductImageWith(db, input));
    assert.equal(await registerPublishedProductImageWith(db, input), null);
  } finally { connection.close(); }
});

test("public gallery attachments are restricted to the product and CDN, without signed URLs", () => {
  const base = "https://cdn.example.org/assets";
  const valid = `${base}/product/a/image.webp`;
  assert.deepEqual(canonicalPublicUrl(valid, base, "a"), {url: valid, key: "product/a/image.webp"});
  for (const url of [
    `${base}/product/b/image.webp`, `${base}/product/a/image.webp?token=test`,
    `${base}/product/a/%2e%2e/image.webp`, "https://different.example.org/assets/product/a/image.webp",
    "/api/admin/products/a/images/example/file",
  ]) assert.throws(() => canonicalPublicUrl(url, base, "a"));
  assert.equal(previewPath("a", "id"), "/api/admin/products/a/images/id/file");
});

test("upload checks declared size, stream size, and format signatures", async () => {
  const png = new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]);
  const gif = new TextEncoder().encode("GIF89a000000");
  const mp4 = new Uint8Array([0,0,0,24,102,116,121,112,105,115,111,109,0,0,0,0]);
  assert.equal(validateAsset(png, "image/png")?.media, "image");
  assert.equal(validateAsset(gif, "image/gif")?.media, "gif");
  assert.equal(validateAsset(mp4, "video/mp4")?.media, "video");
  assert.equal(validateAsset(png, "image/svg+xml"), null);
  assert.equal(validateAsset(png, "image/gif"), null);
  const request = (size: number, length?: number) => new Request("https://shop.test", {
    method: "POST", body: new Uint8Array(size),
    headers: length === undefined ? undefined : { "content-length": String(length) },
  });
  assert.equal((await limitedBytes(request(12), 12)).byteLength, 12);
  await assert.rejects(limitedBytes(request(1, maxProductAssetBytes + 1), maxProductAssetBytes), { status: 413 });
  await assert.rejects(limitedBytes(request(13), 12), { status: 413 });
});

test("only explicitly supported staged product formats resolve to normalized public media", async () => {
  const { publicationPlan, normalizeProductImage } = await import("../src/lib/admin/product-image-transform");
  const photo = publicationPlan("item1", "id1", "image/jpeg", "https://cdn.example.org/assets");
  assert.deepEqual(photo, {
    originalKey: "cms-product-private/item1/id1.jpg", key: "product/item1/cms-id1.webp",
    url: "https://cdn.example.org/assets/product/item1/cms-id1.webp", animated: false, poster: null,
  });
  assert.equal(publicationPlan("item1", "id1", "image/gif", "https://cdn.example.org").animated, true);
  for (const type of ["image/svg+xml", "text/html", "video/mp4"]) {
    assert.throws(() => publicationPlan("item1", "id1", type, "https://cdn.example.org"), { status: 415 });
  }
  const normalized = new TextEncoder().encode("RIFF0000WEBPnormalized");
  const source = new Response(new TextEncoder().encode("GIF89a000000")).body!;
  const fixture = {
    input(body: ReadableStream<Uint8Array>) {
      assert.equal(body, source);
      return { transform(options: { fit: "scale-down" }) {
        assert.equal(options.fit, "scale-down");
        return { async output(options: { format: "image/webp"; anim: boolean; quality: number }) {
          assert.deepEqual(options, { format: "image/webp", quality: 86, anim: true });
          return { response: () => new Response(normalized, { headers: { "content-type": "image/webp" } }) };
        } };
      } };
    },
  };
  assert.deepEqual(await normalizeProductImage(fixture, source, true), normalized);
  const noTransform = { input: () => ({ transform: () => ({
    output: async () => ({ response: () => new Response("GIF89a000000", { headers: { "content-type": "image/webp" } }) }),
  }) }) };
  await assert.rejects(normalizeProductImage(noTransform, source, false), /Invalid normalized image/);
});

test("gallery media requires an existing color for multicolor products and canonicalizes spelling", () => {
  const colors = [" Black ", "Blue", "blue", ""];
  assert.equal(resolveGalleryColor(colors, " bLuE "), "Blue");
  assert.equal(resolveGalleryColor(colors, "BLACK"), "Black");
  assert.throws(() => resolveGalleryColor(colors, null), /Choose an existing product colorway/);
  assert.throws(() => resolveGalleryColor(colors, "Red"), /belongs to this product/);
  assert.equal(resolveGalleryColor([" Blue ", "BLUE"], undefined), null);
  assert.equal(resolveGalleryColor([], undefined), null);
  assert.throws(() => resolveGalleryColor([], "Blue"), /belongs to this product/);
});

test("0030 preserves existing labels and enforces one front/back per color on writes and moves", async () => {
  const SQL = await initializeSqlJs();
  const connection = new SQL.Database();
  try {
    for (const name of readdirSync("cloudflare/migrations").sort()) {
      if (name.endsWith(".sql") && name < "0030") connection.exec(readFileSync(`cloudflare/migrations/${name}`, "utf8"));
    }
    connection.exec(`
      INSERT INTO products(id,name,slug,price) VALUES ('p','Jacket','jacket',150000);
      INSERT INTO product_images(id,product_id,media_type,url,color_variant,alt_text,is_primary) VALUES
        ('one','p','image','/images/1.jpg',' Black ','Front — leather jacket',0),
        ('two','p','image','/images/2.jpg','black','Front: leather jacket',1),
        ('three','p','image','/images/3.jpg','Black','BACK view — leather jacket',0),
        ('four','p','image','/images/4.jpg','Blue','Front — blue jacket',0),
        ('five','p','video','/images/5.mp4','Blue','Back: motion',0),
        ('six','p','image','/images/6.jpg','Blue','Backdrop',0),
        ('seven','p','image','/api/admin/products/p/images/seven/file','Blue','Back: private',0);
    `);
    connection.exec(readFileSync("cloudflare/migrations/0030_product_garment_views.sql", "utf8"));
    const read = (id: string) => {
      const statement = connection.prepare("SELECT garment_view, alt_text, url FROM product_images WHERE id=?");
      try { statement.bind([id]); assert.ok(statement.step()); return statement.getAsObject(); }
      finally { statement.free(); }
    };
    assert.deepEqual(read("one"), { garment_view: "detail", alt_text: "Front — leather jacket", url: "/images/1.jpg" });
    assert.equal(read("two").garment_view, "front");
    assert.equal(read("three").garment_view, "back");
    assert.equal(read("four").garment_view, "front");
    assert.equal(read("five").garment_view, null);
    assert.equal(read("six").garment_view, null);
    assert.equal(read("seven").url, "/api/admin/products/p/images/seven/file");
    assert.throws(() => connection.exec("UPDATE product_images SET garment_view='front' WHERE id='one'"), /idx_product_garment_side/);
    assert.throws(() => connection.exec("UPDATE product_images SET color_variant=' BLACK ' WHERE id='four'"), /idx_product_garment_side/);
    assert.throws(() => connection.exec("UPDATE product_images SET garment_view='back' WHERE id='five'"), /CHECK/);
    connection.exec("UPDATE product_images SET garment_view='detail' WHERE id='two'");
    connection.exec("UPDATE product_images SET garment_view='front' WHERE id='one'");
    assert.equal(read("seven").garment_view, "back");
    assert.throws(() => connection.exec("UPDATE product_images SET garment_view='back' WHERE id='six'"), /idx_product_garment_side/);
    connection.exec("UPDATE product_images SET garment_view='detail' WHERE id='seven'");
    connection.exec("UPDATE product_images SET garment_view='back' WHERE id='six'");
    assert.throws(() => connection.exec("UPDATE product_images SET garment_view='back' WHERE id='seven'"), /idx_product_garment_side/);
    assert.equal(read("one").garment_view, "front");
    assert.equal(read("six").garment_view, "back");
  } finally { connection.close(); }
});

test("a gallery operator can edit just the garment view, but not invent a side", () => {
  const value = { action: "metadata", id: crypto.randomUUID() };
  for (const garment_view of ["front", "back", "detail"]) {
    assert.ok(mediaMutation.safeParse({ ...value, garment_view }).success);
  }
  for (const garment_view of [undefined, "Front", "left", null, ""]) {
    assert.equal(mediaMutation.safeParse({ ...value, garment_view }).success, false);
  }
});

test("private gallery previews accept only exact product-bound current and legacy keys", async () => {
  const { privateGalleryObjectKey } = await import("../src/lib/admin/product-gallery-validation");
  const id = crypto.randomUUID();
  assert.equal(privateGalleryObjectKey("coat", id, "image/webp", `cms-product-private/coat/${id}.webp`)?.media, "image");
  assert.equal(privateGalleryObjectKey("coat", id, "image/jpeg", `product-staging/coat/${id}`)?.media, "image");
  for (const [type, key] of [
    ["image/jpeg", `product-staging/another/${id}`],
    ["image/jpeg", `product-staging/coat/${id}/copy`],
    ["video/mp4", `product-staging/coat/${id}`],
    ["image/webp", `cms-product-private/coat/${id}.png`],
    ["image/webp", `product/coat/${id}.webp`],
  ]) assert.equal(privateGalleryObjectKey("coat", id, type, key), null);
});

test("legacy private upload recovery excludes unrelated, incomplete, attached and removed records", async () => {
  const { listRestorableProductDrafts } = await import("../src/lib/admin/product-gallery-queries");
  const SQL = await initializeSqlJs();
  const connection = new SQL.Database();
  try {
    for (const name of readdirSync("cloudflare/migrations").filter(name => name.endsWith(".sql")).sort()) {
      connection.exec(readFileSync(`cloudflare/migrations/${name}`, "utf8"));
    }
    connection.exec(`
      INSERT INTO users (id,email) VALUES ('admin','owner@example.test');
      INSERT INTO products (id,name,slug,price,is_active) VALUES ('coat','Coat','coat',0,0),('other','Other','other',0,0);
      INSERT INTO product_media_staging(id,product_id,actor_user_id,object_key,content_type,byte_length,state) VALUES
        ('ready','coat','admin','product-staging/coat/ready','image/webp',900,'ready'),
        ('failed','coat','admin','product-staging/coat/failed','image/webp',900,'failed'),
        ('attached','coat','admin','product-staging/coat/attached','image/webp',900,'ready'),
        ('published','coat','admin','product-staging/coat/published','image/webp',900,'ready'),
        ('deleted','coat','admin','product-staging/coat/deleted','image/webp',900,'ready'),
        ('other','other','admin','product-staging/other/other','image/webp',900,'ready'),
        ('wrong-key','coat','admin','product-staging/other/wrong-key','image/webp',900,'ready');
      INSERT INTO product_images(id,product_id,media_type,url) VALUES ('attached','coat','image','/stay-private');
      INSERT INTO product_media(product_id,object_key) VALUES ('coat','product/coat/published.webp');
      INSERT INTO admin_activity_log(id,admin_user_id,action,entity_type,entity_id,summary)
        VALUES ('log','admin','deleted','product_image','deleted','Removed');
    `);
    const result = await listRestorableProductDrafts((parts, ...values) => {
      const statement = connection.prepare(parts.join("?"));
      try {
        statement.bind(values as Value[]);
        const rows = [];
        while (statement.step()) rows.push(statement.getAsObject());
        return rows;
      } finally { statement.free(); }
    }, "coat");
    assert.deepEqual(result.map(row => row.id), ["ready"]);
  } finally { connection.close(); }
});
