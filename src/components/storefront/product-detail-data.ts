import { isProductAssetKey, isProductImageKey, productImagePath, publishedProductKey } from "@/lib/r2/public-product-assets";
import { garmentView, type GarmentView } from "@/lib/garment-view";
import type { ProductImage } from "@/lib/db/d1/product_images";

export type DetailMedia = Pick<
  ProductImage,
  "id" | "url" | "thumbnail_url" | "alt_text" | "media_type" | "color_variant" | "garment_view"
>;

export { garmentView, type GarmentView };

/** A structured side always beats a legacy label on an older attachment. */
export function garmentViewAssets(media: DetailMedia[]) {
  const get = (side: GarmentView) =>
    media.find((asset) => asset.media_type === "image" && asset.garment_view === side)
    ?? media.find((asset) => garmentView(asset) === side);
  return { front: get("front"), back: get("back") };
}

/** Only pass already-public assets filtered to the destination colorway. */
export function matchingGarmentView(media: DetailMedia[], preferred: GarmentView | null) {
  const sides = garmentViewAssets(media);
  return (preferred && sides[preferred]) || sides.front || media.find((asset) => asset.media_type === "image") || media[0];
}

export function colorKey(value: string | null): string {
  return value?.trim().toLowerCase() ?? "";
}

/**
 * Public detail data must not include admin previews, signed object URLs or arbitrary
 * origins. The managed public R2 prefix is the only external source accepted here.
 */
export function publicProductAssetUrl(value: string | null, publicBase: string | undefined, productId?: string) {
  if (!value || /[\\\u0000-\u001f\u007f]/u.test(value)) return null;
  try {
    if (value.startsWith("/") && !value.startsWith("//")) {
      const parsed = new URL(value, "https://storefront.invalid");
      const pathname = decodeURIComponent(parsed.pathname);
      if (parsed.origin !== "https://storefront.invalid" || pathname.includes("%")) return null;
      if (!/^\/(?:images|media|products)\/[a-z0-9_./ -]+\.(?:png|jpe?g|webp|avif|gif|mp4|webm)$/i.test(pathname)) return null;
      return parsed.search || parsed.hash ? null : value;
    }
    if (!publicBase) return null;
    const parsed = new URL(value);
    const base = new URL(publicBase);
    const prefix = base.pathname.replace(/\/$/, "") + "/";
    if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash ||
        parsed.protocol !== "https:" || parsed.origin !== base.origin ||
        parsed.username || parsed.password || parsed.search || parsed.hash || !parsed.pathname.startsWith(prefix)) return null;
    const path = decodeURIComponent(parsed.pathname.slice(prefix.length));
    return isProductAssetKey(path, productId) ? parsed.href : null;
  } catch {
    return null;
  }
}

// Managed photos are served from the public bucket through the storefront.
// The stored origin can be an R2 API endpoint rather than a public CDN.
export function storefrontProductImage(value: string | null, publicBase: string | undefined, productId: string) {
  if (!value) return null;
  const key = publishedProductKey(value, publicBase, productId);
  if (key && isProductImageKey(key)) return productImagePath(productId, key);
  return value.startsWith("/") ? publicProductAssetUrl(value, publicBase, productId) : null;
}

export function publicProductGallery(rows: ProductImage[], publicBase: string | undefined): DetailMedia[] {
  return [...rows]
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order || a.id.localeCompare(b.id))
    .flatMap((row) => {
      const key = row.media_type === "video" ? publishedProductKey(row.url, publicBase, row.product_id) : null;
      const url = key && /\.(mp4|webm)$/i.test(key) ? productImagePath(row.product_id, key)
        : row.media_type === "video" ? publicProductAssetUrl(row.url, publicBase, row.product_id)
        : storefrontProductImage(row.url, publicBase, row.product_id);
      if (!url) return [];
      return [{
        id: row.id,
        url,
        thumbnail_url: storefrontProductImage(row.thumbnail_url, publicBase, row.product_id),
        alt_text: row.alt_text,
        garment_view: row.garment_view,
        media_type: row.media_type,
        color_variant: row.color_variant,
      }];
    });
}

type LegacyProductAsset = { object_key: string; alt_text: string | null };

export function legacyProductAssetUrl(key: string, publicBase: string | undefined, productId: string) {
  if (!isProductAssetKey(key, productId)) return null;
  return productImagePath(productId, key);
}

export function combinedProductGallery(
  rows: ProductImage[], legacyRows: LegacyProductAsset[], publicBase: string | undefined, productId: string,
): DetailMedia[] {
  const gallery = publicProductGallery(rows.filter((row) => row.product_id === productId), publicBase);
  const included = new Set(gallery.map(({ url }) => url));
  for (const { object_key, alt_text } of legacyRows) {
    const url = legacyProductAssetUrl(object_key, publicBase, productId);
    if (!url || included.has(url)) continue;
    included.add(url);
    gallery.push({
      id: `legacy:${object_key}`, url, thumbnail_url: null, alt_text, color_variant: null, garment_view: null,
      media_type: /\.(mp4|webm)$/i.test(url) ? "video" : /\.gif$/i.test(url) ? "gif" : "image",
    });
  }
  return gallery;
}

export type DetailVariant = {
  id: string; size: string | null; colorName: string | null; colorHex: string | null; stock: number; price: number;
};

// A batch can have one created_at value and random IDs. Never expose UUID
// ordering as a garment size run; keep custom labels intact.
const garmentSizes = ["xxxs", "xxs", "xs", "s", "m", "l", "xl", "xxl", "xxxl", "4xl", "5xl", "6xl"];
const aliases = new Map([["2xs", "xxs"], ["3xs", "xxxs"], ["2xl", "xxl"], ["3xl", "xxxl"]]);
const numericSize = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function sizeRank(value: string) {
  const rank = garmentSizes.indexOf(aliases.get(value) ?? value);
  return rank < 0 ? garmentSizes.length : rank;
}

export function sizesForColor<T extends DetailVariant>(variants: T[], color: string) {
  return variants.filter((variant) => colorKey(variant.colorName) === colorKey(color))
    .sort((a, b) => {
      const first = colorKey(a.size);
      const second = colorKey(b.size);
      return sizeRank(first) - sizeRank(second) || numericSize.compare(first, second);
    });
}

/** Match the catalog: never advertise an unavailable size as the starting price. */
export function colorwayOffer(sizes: DetailVariant[], base: number, selected?: DetailVariant) {
  if (selected) return { price: selected.price, from: false };
  const available = sizes.filter((variant) => variant.stock > 0);
  const prices = (available.length ? available : sizes).map((variant) => variant.price);
  return { price: prices.length ? Math.min(...prices) : base, from: new Set(prices).size > 1 };
}

export function sizeForColor<T extends DetailVariant>(variants: T[], color: string, previous?: T) {
  const options = sizesForColor(variants, color);
  return (previous && options.find((variant) => colorKey(variant.size) === colorKey(previous.size))) ??
    options.find((variant) => variant.stock > 0) ?? options[0];
}

/** A sized item is never added or subscribed without the shopper's choice. */
export function selectedPurchaseVariant<T extends DetailVariant>(sizes: T[], variantId: string) {
  return sizes.find((option) => option.id === variantId)
    ?? (sizes.length === 1 && !sizes[0].size ? sizes[0] : undefined);
}

export function carryChosenSize<T extends DetailVariant>(variants: T[], color: string, selected?: T) {
  if (!selected) return undefined;
  return sizesForColor(variants, color).find((option) => colorKey(option.size) === colorKey(selected.size));
}

/** Match admin's rule: only distinct, named colorways require tagged media. */
export function requiresColorSpecificMedia(variants: DetailVariant[]) {
  return new Set(variants.map(({ colorName }) => colorKey(colorName)).filter(Boolean)).size > 1;
}

export function mediaForColor(
  media: DetailMedia[],
  color: string,
  fallback: DetailMedia | null,
  { exactOnly = false }: { exactOnly?: boolean } = {},
): DetailMedia[] {
  const key = colorKey(color);
  const exact = media.filter((asset) => colorKey(asset.color_variant) === key);
  if (exact.length || exactOnly) return exact;
  const untagged = media.filter((asset) => !colorKey(asset.color_variant));
  if (untagged.length) return untagged;
  return fallback && !colorKey(fallback.color_variant) ? [fallback] : [];
}

export function colorwayContrast(hex: string) {
  const value = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(hex) ? hex.slice(1) : "eeeeec";
  const rgb = value.length === 3 ? [...value].map((digit) => digit.repeat(2)).join("") : value;
  const linear = rgb.match(/../g)!.map((pair) => {
    const value = Number.parseInt(pair, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  return luminance < 0.179 ? "#ffffff" : "#000000";
}


/** Keep a compact 2×2 image grid and never substitute textual cards for missing photography. */
export function relatedProductPhotos<T extends { id: string; image_url: string | null }>(pieces: T[], productId: string) {
  return pieces.filter((piece): piece is T & { image_url: string } =>
    piece.id !== productId && typeof piece.image_url === "string" && piece.image_url.length > 0,
  ).slice(0, 4);
}
