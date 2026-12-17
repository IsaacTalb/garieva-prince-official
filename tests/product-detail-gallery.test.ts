import assert from "node:assert/strict";
import { test } from "node:test";
import { publishedProductKey, registeredProductAsset, resolveMediaRange } from "../src/lib/r2/public-product-assets";
import type { ProductImage } from "../src/lib/db/d1/product_images";
import { garmentView, garmentViewAssets, matchingGarmentView, relatedProductPhotos, requiresColorSpecificMedia, carryChosenSize, selectedPurchaseVariant, colorwayOffer, colorwayContrast, combinedProductGallery, mediaForColor, sizeForColor, sizesForColor, publicProductAssetUrl, publicProductGallery } from "../src/components/storefront/product-detail-data";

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

test("detail merges existing public uploads with CMS photos, without exposing drafts or another product's files", () => {
  const older = "garieva-prince/media/products/p1/drive-photo.img";
  const next = "product/p1/editorial/second.webp";
  const rows = combinedProductGallery([
    asset("draft", { url: "/api/admin/products/p1/images/some-id/file", is_primary: true }),
    asset("cover", { is_primary: true }),
    asset("bad-cross-product", { url: `${base}/product/p2/shared.webp` }),
  ], [
    { object_key: "product/p1/cover.webp", alt_text: "duplicate" },
    { object_key: older, alt_text: "Legacy photo" },
    { object_key: next, alt_text: "Nested photo" },
    { object_key: "product/p2/secret.webp", alt_text: null },
    { object_key: "cms-product-private/p1/secret.webp", alt_text: null },
    { object_key: "product/p1/sub/../file.webp", alt_text: null },
  ], base, "p1");
  assert.deepEqual(rows.map(({ url }) => url), ["product/p1/cover.webp", older, next].map(key => `/media/product-assets/p1/${key}`));
  assert.equal(rows[1].alt_text, "Legacy photo");
});


test("public photo delivery only serves exact registered images, not drafts, unrelated or unattached objects", () => {
  const image = "product/p1/normalized.webp";
  const poster = "product/p1/poster.webp";
  const legacy = "garieva-prince/media/products/p1/legacy.img";
  const draft = asset("draft", { url: "/api/admin/products/p1/images/id/file", thumbnail_url: `${base}/${poster}` });
  const published = asset("photo", { url: `${base}/${image}`, thumbnail_url: `${base}/${poster}` });
  assert.equal(registeredProductAsset("p1", image, base, [published], []), true);
  assert.equal(registeredProductAsset("p1", poster, base, [published], []), true);
  assert.equal(registeredProductAsset("p1", poster, base, [draft], []), false);
  assert.equal(registeredProductAsset("p2", image, base, [published], []), false);
  assert.equal(registeredProductAsset("p1", image, base, [], []), false);
  assert.equal(registeredProductAsset("p1", legacy, undefined, [], [{ object_key: legacy }]), true);
  assert.equal(registeredProductAsset("p1", "cms-product-private/p1/private.webp", base, [], [{ object_key: "cms-product-private/p1/private.webp" }]), false);
  assert.equal(registeredProductAsset("p1", image, base, [asset("signed", { url: `${base}/${image}?signature=secret` })], []), false);
});


test("automatic uploads use same-origin delivery without CDN configuration; video ranges are bounded", () => {
  const key = "product/p1/cms-upload.mp4";
  const url = `/media/product-assets/p1/${key}`;
  assert.equal(publishedProductKey(url, undefined, "p1"), key);
  assert.equal(publishedProductKey(url, undefined, "p2"), null);
  assert.equal(publishedProductKey(url + "?token=secret", undefined, "p1"), null);
  assert.deepEqual(publicProductGallery([asset("upload", { url, media_type: "video" })], undefined).map(row => row.url), [url]);
  assert.deepEqual(resolveMediaRange("bytes=2-5", 12), { offset: 2, length: 4 });
  assert.deepEqual(resolveMediaRange("bytes=-30", 12), { offset: 0, length: 12 });
  assert.deepEqual(resolveMediaRange("bytes=11-", 12), { offset: 11, length: 1 });
  for (const value of ["bytes=12-", "bytes=5-4", "bytes=-0", "bytes=0-3,8-"]) assert.equal(resolveMediaRange(value, 12), null);
});


test("Black and Blue jacket share a listing but never show each other's media or sizes", () => {
  const variants = [
    { id: "black-m", colorName: "Black", colorHex: "#141414", size: "M", stock: 14, price: 1 },
    { id: "black-l", colorName: "Black", colorHex: "#141414", size: "L", stock: 18, price: 1 },
    { id: "blue-m", colorName: " Blue ", colorHex: "#204bc0", size: "M", stock: 16, price: 1 },
    { id: "blue-l", colorName: "Blue", colorHex: "#204bc0", size: "L", stock: 19, price: 1 },
    { id: "blue-xl", colorName: "Blue", colorHex: "#204bc0", size: "XL", stock: 20, price: 1 },
  ];
  const rows = publicProductGallery([
    asset("black", { color_variant: "Black" }), asset("blue", { color_variant: "BLUE" }), asset("old"),
  ], base);
  assert.deepEqual(sizesForColor(variants, "BLACK").map(({ size, stock }) => [size, stock]), [["M", 14], ["L", 18]]);
  assert.deepEqual(sizesForColor(variants, "blue").map(({ size, stock }) => [size, stock]), [["M", 16], ["L", 19], ["XL", 20]]);
  assert.equal(sizeForColor(variants, "blue", variants[0])?.id, "blue-m");
  assert.equal(sizeForColor(variants, "black", variants[4])?.id, "black-m");
  assert.deepEqual(mediaForColor(rows, "black", null, { exactOnly: true }).map(({ id }) => id), ["black"]);
  assert.deepEqual(mediaForColor(rows, " blue ", null, { exactOnly: true }).map(({ id }) => id), ["blue"]);
  assert.deepEqual(mediaForColor(rows.filter(({ id }) => id !== "blue"), "blue", rows[0], { exactOnly: true }), []);
  assert.deepEqual(mediaForColor(rows, "white", null).map(({ id }) => id), ["old"]);
});


test("purchase sheets only carry an explicitly chosen size available in the next color", () => {
  const blueM = { id: "blue-m", colorName: "Blue", colorHex: "#263c9f", size: "M", stock: 0, price: 90 };
  const blueXL = { ...blueM, id: "blue-xl", size: "XL", stock: 20 };
  const blackM = { ...blueM, id: "black-m", colorName: "Black", stock: 14 };
  const blackL = { ...blackM, id: "black-l", size: "L" };
  const variants = [blackM, blackL, blueM, blueXL];
  assert.equal(selectedPurchaseVariant([blackM, blackL], ""), undefined);
  assert.equal(selectedPurchaseVariant([blackM, blackL], blueXL.id), undefined);
  assert.equal(selectedPurchaseVariant([blackM, blackL], blackM.id), blackM);
  assert.equal(carryChosenSize(variants, "blue", blackM), blueM);
  assert.equal(carryChosenSize(variants, "Blue", blackL), undefined);
  assert.equal(carryChosenSize(variants, "Blue"), undefined);
  const standard = { ...blackM, size: null };
  assert.equal(selectedPurchaseVariant([standard], ""), standard);
});


test("the product viewer recommends at most four other products with actual images", () => {
  const pieces = [
    { id: "current", image_url: "/images/current.webp" },
    { id: "no-photo", image_url: null },
    ...["a", "b", "c", "d", "e", "f"].map(id => ({ id, image_url: `/images/${id}.webp` })),
  ];
  const photos = relatedProductPhotos(pieces, "current");
  assert.deepEqual(photos.map(({ id }) => id), ["a", "b", "c", "d"]);
  assert.equal(relatedProductPhotos(pieces.slice(0, 2), "current").length, 0);
});

test("only distinct named colors require tagged media; standard sizes do not hide photos", () => {
  const standard = { id: "std", colorName: null, colorHex: null, size: "L", stock: 5, price: 90000 };
  const black = { ...standard, id: "black", colorName: " Black ", price: 110000 };
  const blue = { ...black, id: "blue", colorName: "Blue", price: 120000 };
  const rows = publicProductGallery([asset("shared"), asset("blue", { color_variant: "Blue" })], base);
  assert.equal(requiresColorSpecificMedia([standard, black, { ...black, colorName: "BLACK" }]), false);
  assert.deepEqual(mediaForColor(rows, "Black", null, { exactOnly: requiresColorSpecificMedia([standard, black]) }).map(({ id }) => id), ["shared"]);
  assert.equal(requiresColorSpecificMedia([standard, black, blue]), true);
  assert.deepEqual(mediaForColor(rows, "Black", null, { exactOnly: true }), []);
  assert.equal(selectedPurchaseVariant(sizesForColor([black, blue], "Blue"), blue.id)?.price, 120000);
});

test("front and back controls choose explicitly labeled stills from the current color only", () => {
  const rows = publicProductGallery([
    asset("red-front", { color_variant: "Red", alt_text: "Front: red jacket" }),
    asset("red-back", { color_variant: "Red", alt_text: "BACK view — red jacket" }),
    asset("blue-front", { color_variant: "Blue", alt_text: "Front: blue jacket" }),
    asset("blue-detail", { color_variant: "Blue", alt_text: "Backdrop behind blue jacket" }),
    asset("blue-video", { color_variant: "Blue", alt_text: "Back: blue jacket", media_type: "video", url: `${base}/product/p1/blue-video.mp4` }),
  ], base);
  const red = garmentViewAssets(mediaForColor(rows, "Red", null, { exactOnly: true }));
  assert.equal(red.front?.id, "red-front");
  assert.equal(red.back?.id, "red-back");
  const blue = garmentViewAssets(mediaForColor(rows, "Blue", null, { exactOnly: true }));
  assert.equal(blue.front?.id, "blue-front");
  assert.equal(blue.back, undefined);
  assert.equal(garmentView({ media_type: "image", alt_text: "Backpack detail" }), null);
});

test("structured views beat labels and preserve the selected side only where a matching public photo exists", () => {
  const rows = publicProductGallery([
    asset("black-detail", { color_variant: "Black", is_primary: true, garment_view: "detail", alt_text: "Front: zipper detail" }),
    asset("black-front", { color_variant: "Black", garment_view: "front", alt_text: "A leather jacket with silver hardware" }),
    asset("black-back", { color_variant: "Black", garment_view: "back" }),
    asset("red-front", { color_variant: "Red", alt_text: "Front — red jacket" }),
    asset("red-back", { color_variant: "Red", alt_text: "Back — red jacket" }),
    asset("blue-front", { color_variant: "Blue", garment_view: "front", alt_text: "Blue jacket with welt pockets" }),
    asset("blue-back", { color_variant: "Blue", garment_view: "back", url: "/api/admin/products/p1/images/blue-back/file" }),
    asset("grey-film", { color_variant: "Grey", media_type: "video", url: `${base}/product/p1/grey.mp4`, is_primary: true }),
    asset("grey-photo", { color_variant: "Grey", garment_view: "detail" }),
  ], base);
  const color = (name: string) => mediaForColor(rows, name, null, { exactOnly: true });
  assert.equal(matchingGarmentView(color("black"), null)?.id, "black-front");
  assert.equal(matchingGarmentView(color("black"), "back")?.id, "black-back");
  assert.equal(matchingGarmentView(color("red"), "back")?.id, "red-back");
  assert.equal(matchingGarmentView(color("blue"), "back")?.id, "blue-front");
  assert.equal(garmentViewAssets(color("blue")).back, undefined);
  assert.equal(matchingGarmentView(color("grey"), "back")?.id, "grey-photo");
  assert.equal(matchingGarmentView(color("grey").slice(0, 1), "back")?.id, "grey-film");
  assert.equal(matchingGarmentView(color("green"), "back"), undefined);
  assert.equal(color("black")[0].alt_text, "Front: zipper detail");
  assert.equal(garmentView(color("black")[0]), null);
  assert.equal(garmentViewAssets(color("black")).front?.alt_text, "A leather jacket with silver hardware");
});

test("batch sizes sort naturally within a color and prices follow purchasable variants", () => {
  const black = { colorName: "Black", colorHex: "#141414", stock: 7, price: 150000 };
  const variants = [
    { ...black, id: "1", size: "XL", price: 200000 },
    { ...black, id: "2", size: "XXL" },
    { ...black, id: "3", size: "S", stock: 0, price: 75000 },
    { ...black, id: "4", size: "M" },
    { ...black, id: "5", size: "L" },
    { ...black, id: "6", size: "XS", colorName: "Blue", price: 110000 },
  ];
  const sizes = sizesForColor(variants, " Black ");
  assert.deepEqual(sizes.map(({ size }) => size), ["S", "M", "L", "XL", "XXL"]);
  assert.equal(variants[0].size, "XL");
  assert.deepEqual(colorwayOffer(sizes, 90000), { price: 150000, from: true });
  assert.deepEqual(colorwayOffer(sizes, 90000, selectedPurchaseVariant(sizes, "1")), { price: 200000, from: false });
  assert.deepEqual(colorwayOffer(sizesForColor(variants, "blue"), 90000), { price: 110000, from: false });
  assert.deepEqual(colorwayOffer([], 90000), { price: 90000, from: false });
});
