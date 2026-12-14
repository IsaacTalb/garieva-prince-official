import assert from "node:assert/strict";
import test from "node:test";
import { siteAssetPath, siteAssetStill } from "../src/schemas/site-media";
import { normalizedSiteUpload } from "../src/lib/admin/site-media-upload";
import type { ProductImageTransforms } from "../src/lib/admin/product-image-transform";

const image = "/media/site-assets/30000000-0000-4000-a000-000000000001.webp";
const video = "/media/site-assets/30000000-0000-4000-a000-000000000001.mp4";
test("site media resolves only its own key space and exposes a still for native GIFs", () => {
  assert.equal(siteAssetPath(video)?.mime, "video/mp4");
  assert.equal(siteAssetPath(image)?.key, "cms-site-assets/30000000-0000-4000-a000-000000000001.webp");
  assert.equal(siteAssetStill(image), image + "?still=1");
  assert.equal(siteAssetStill(video), null);
  for (const path of [image + "?still=1", image + "#hash", "//external.test" + image,
    image.replace(".webp", ".svg"), image.replace("/site-assets/", "/site-assets/../")]) {
    assert.equal(siteAssetPath(path), null);
  }
});

test("site media preserves video bytes and generates both animated and still WebP", async () => {
  const source = Uint8Array.of(1, 2, 3);
  const normal = new TextEncoder().encode("RIFF....WEBP");
  const anim: boolean[] = [];
  const binding: ProductImageTransforms = {
    input: () => ({
      transform: () => ({
        output: async (config) => {
          anim.push(config.anim);
          return { response: () => new Response(normal, { headers: { "content-type": "image/webp" } }) };
        },
      }),
    }),
  };
  assert.equal(await normalizedSiteUpload(source, "video"), source);
  assert.deepEqual(await normalizedSiteUpload(source, "gif", binding), normal);
  assert.deepEqual(await normalizedSiteUpload(source, "image", binding), normal);
  assert.deepEqual(anim, [true, false]);
  await assert.rejects(normalizedSiteUpload(source, "image"), /processing is unavailable/);
});
