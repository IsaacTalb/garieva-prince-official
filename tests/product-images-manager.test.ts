import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { createRequire } from "node:module";
import {
  registerPublishedProductImageWith, reorderProductImagesWith, setPrimaryProductImageWith,
} from "../src/lib/admin/product-gallery-queries";
import {
  canonicalPublicUrl, limitedBytes, maxProductAssetBytes, previewPath, validateAsset,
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

test("publication checks the actual storefront URL and rejects private, redirected, or non-image responses", async () => {
  const { confirmPublicPhoto } = await import("../src/lib/admin/product-image-transform");
  const url = "https://public.example.test/product/p1/normalized.webp";
  await confirmPublicPhoto(url, async (input, init) => {
    assert.equal(input, url);
    assert.equal(init?.method, "HEAD");
    assert.equal(init?.redirect, "manual");
    assert.equal(init?.headers, undefined);
    return new Response(null, { headers: { "content-type": "image/webp" } });
  });
  for (const status of [301, 403, 404, 200]) {
    await assert.rejects(confirmPublicPhoto(url, async () =>
      new Response(null, { status, headers: { "content-type": "text/html" } })), { status: 503 });
  }
});
