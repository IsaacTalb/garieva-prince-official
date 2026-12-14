import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProductImage } from "../src/lib/db/d1/product_images";
import { colorwayContrast, mediaForColor, publicProductAssetUrl, publicProductGallery } from "../src/components/storefront/product-detail-data";

const base = "https://media.example.test/assets";
const asset = (id: string, input: Partial<ProductImage> = {}): ProductImage => ({
  id,
  product_id: "p1",
  media_type: "image",
  url: `${base}/product/p1/${id}.webp`,
  thumbnail_url: null,
  alt_text: null,
  color_variant: null,
  sort_order: 0,
  is_primary: false,
  created_at: "2026-12-14 00:00:00",
  updated_at: "2026-12-14 00:00:00",
  ...input,
});

test("storefront accepts public R2 assets but does not serialize private or signed media", () => {
  assert.equal(publicProductAssetUrl(`${base}/product/p1/photo.webp`, base), `${base}/product/p1/photo.webp`);
  assert.equal(publicProductAssetUrl(`${base}/garieva-prince/media/products/p1/legacy.img`, base),
    `${base}/garieva-prince/media/products/p1/legacy.img`);
  for (const url of [
    "/api/admin/products/p1/images/id/file",
    "/images/../api/admin/products/p1/images/id/file.webp",
    "https://media.example.test.evil.test/assets/product/p1/photo.webp",
    "https://media.example.test/assets2/product/p1/photo.webp",
    "https://private.example.test/product/p1/photo.webp",
    "https://media.example.test/assets/product/p1/photo.webp?X-Amz-Signature=secret",
    "//media.example.test/assets/product/p1/photo.webp",
    "javascript:alert(1)",
  ]) {
    assert.equal(publicProductAssetUrl(url, base), null, url);
  }

  const primary = asset("private-1", { url: "/api/admin/products/p1/images/id/file", is_primary: true });
  const movie = asset("movie", {
    url: `${base}/product/p1/movie.mp4`, media_type: "video",
    thumbnail_url: "/api/admin/products/p1/images/poster/file",
  });
  const publicRows = publicProductGallery([primary, movie], base);
  assert.deepEqual(publicRows.map(({ id, thumbnail_url }) => [id, thumbnail_url]), [["movie", null]]);
});

test("gallery gives primary assets priority and never shows another color's assets", () => {
  const rows = publicProductGallery([
    asset("later", { sort_order: 20, color_variant: "Charcoal" }),
    asset("shared"),
    asset("cover", { is_primary: true, sort_order: 30, color_variant: " CHARCOAL " }),
    asset("snow", { color_variant: "White", sort_order: -1 }),
  ], base);
  assert.deepEqual(rows.map(({ id }) => id), ["cover", "snow", "shared", "later"]);
  assert.deepEqual(mediaForColor(rows, "charcoal", null).map(({ id }) => id), ["cover", "later"]);
  assert.deepEqual(mediaForColor(rows, "blue", null).map(({ id }) => id), ["shared"]);
  assert.deepEqual(mediaForColor(rows.filter(({ id }) => id !== "shared"), "blue", null), []);
});

test("colorway text switches for black, blue, near-white and medium gray", () => {
  assert.equal(colorwayContrast("#000"), "#ffffff");
  assert.equal(colorwayContrast("#17368c"), "#ffffff");
  assert.equal(colorwayContrast("#efefef"), "#000000");
  assert.equal(colorwayContrast("#777"), "#000000");
  assert.equal(colorwayContrast("invalid"), "#000000");
});
