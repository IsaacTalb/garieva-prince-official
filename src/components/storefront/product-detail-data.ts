import type { ProductImage } from "@/lib/db/d1/product_images";

export type DetailMedia = Pick<
  ProductImage,
  "id" | "url" | "thumbnail_url" | "alt_text" | "media_type" | "color_variant"
>;

export function colorKey(value: string | null): string {
  return value?.trim().toLowerCase() ?? "";
}

/**
 * Public detail data must not include admin previews, signed object URLs or arbitrary
 * origins. The managed public R2 prefix is the only external source accepted here.
 */
export function publicProductAssetUrl(value: string | null, publicBase: string | undefined) {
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
    if (base.protocol !== "https:" || parsed.protocol !== "https:" || parsed.origin !== base.origin ||
        parsed.username || parsed.password || parsed.search || parsed.hash || !parsed.pathname.startsWith(prefix)) return null;
    const path = decodeURIComponent(parsed.pathname.slice(prefix.length));
    return /^(?:product|garieva-prince\/media\/products)\/[a-z0-9_-]+\/[a-z0-9_.-]+\.(?:png|jpe?g|webp|avif|gif|mp4|webm|img)$/i.test(path) ? value : null;
  } catch {
    return null;
  }
}

export function publicProductGallery(rows: ProductImage[], publicBase: string | undefined): DetailMedia[] {
  return [...rows]
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order || a.id.localeCompare(b.id))
    .flatMap((row) => {
      const url = publicProductAssetUrl(row.url, publicBase);
      if (!url) return [];
      return [{
        id: row.id,
        url,
        thumbnail_url: publicProductAssetUrl(row.thumbnail_url, publicBase),
        alt_text: row.alt_text,
        media_type: row.media_type,
        color_variant: row.color_variant,
      }];
    });
}

export function mediaForColor(
  media: DetailMedia[],
  color: string,
  fallback: DetailMedia | null,
): DetailMedia[] {
  if (color) {
    const exact = media.filter((asset) => colorKey(asset.color_variant) === color);
    if (exact.length) return exact;
  }
  const shared = media.filter((asset) => !colorKey(asset.color_variant));
  if (shared.length) return shared;
  return fallback ? [fallback] : [];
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
