import assert from "node:assert/strict";
import { test } from "node:test";
import { prepareProductMedia } from "../src/lib/admin/prepare-product-media";
import { getPublicProductFile, listPublicProductFiles } from "../src/lib/r2/product-media-bucket";

test("normalizes an uploaded image and publishes photo, animation and video without S3 credentials or CDN URLs", async () => {
  const store = new Map<string, { body: Uint8Array; httpMetadata: { contentType: string } }>();
  const requests: boolean[] = [];
  const context = Symbol.for("__cloudflare-context__");
  const global = globalThis as unknown as Record<symbol, unknown>;
  const prior = global[context];
  const fixture = new TextEncoder().encode("RIFF0000WEBPfixture");
  global[context] = { env: {
    IMAGES: { input: () => ({ transform: () => ({ output: async ({ anim }: { anim: boolean }) => {
      requests.push(anim);
      return { response: () => new Response(fixture, { headers: { "Content-Type": "image/webp" } }) };
    } }) }) },
    PRODUCT_MEDIA_PUBLIC: {
      async put(key: string, body: Uint8Array, { httpMetadata }: { httpMetadata: { contentType: string } }) {
        store.set(key, { body, httpMetadata });
      },
      async head(key: string) {
        const item = store.get(key);
        return item ? { size: item.body.byteLength, httpMetadata: item.httpMetadata } : null;
      },
      async get(key: string, options?: { range: { offset: number; length: number } }) {
        const item = store.get(key);
        if (!item) return null;
        const range = options?.range;
        const body = range ? item.body.slice(range.offset, range.offset + range.length) : item.body;
        return { body: new Response(new Uint8Array(body)).body, size: item.body.byteLength, httpMetadata: item.httpMetadata };
      },
      async list({ prefix }: { prefix: string }) {
        return { objects: [...store].filter(([key]) => key.startsWith(prefix))
          .map(([key, item]) => ({ key, size: item.body.byteLength })), truncated: false };
      },
    },
  } };
  try {
    const photo = await prepareProductMedia("p1", "photo", new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]), "image/png");
    assert.deepEqual(photo, { media_type: "image", url: "/media/product-assets/p1/product/p1/cms-photo.webp", thumbnail_url: null });
    const gif = await prepareProductMedia("p1", "gif", new TextEncoder().encode("GIF89a000000"), "image/gif");
    assert.equal(gif.thumbnail_url, "/media/product-assets/p1/product/p1/cms-gif-poster.webp");
    const movie = new Uint8Array([0,0,0,24,102,116,121,112,105,115,111,109,0,0,0,0]);
    const video = await prepareProductMedia("p1", "video", movie, "video/mp4");
    assert.equal(video.thumbnail_url, null);
    assert.equal(video.url, "/media/product-assets/p1/product/p1/cms-video.mp4");
    assert.deepEqual(requests, [false, true, false]);
    assert.equal((await listPublicProductFiles("product/p1/")).files.length, 4);
    const part = await getPublicProductFile("product/p1/cms-video.mp4", { offset: 4, length: 4 });
    assert.equal(part?.mime, "video/mp4");
    assert.equal(part?.length, 4);
    assert.equal(await new Response(part?.body).text(), "ftyp");
    await assert.rejects(prepareProductMedia("p1", "bad", movie, "image/png"), { status: 400 });
    assert.equal(store.size, 4);
  } finally {
    if (prior === undefined) delete global[context];
    else global[context] = prior;
  }
});
