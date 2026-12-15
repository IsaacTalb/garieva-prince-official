import "server-only";
import { colorKey, storefrontProductImage } from "@/components/storefront/product-detail-data";
import { firstPublishedMedia } from "./catalog";
import { getDatabase } from "./client";

type Media = { image_url: string | null; image_alt: string | null };

export async function getWardrobeMedia(ids: string[]) {
  const keys = [...new Set(ids)];
  const exact = new Map<string, Map<string, Media>>();
  const covers = await firstPublishedMedia(keys, true);
  if (keys.length) {
    const db = getDatabase();
    const rows = await db`
      SELECT i.product_id, i.color_variant, i.url, i.thumbnail_url, i.alt_text, i.media_type
      FROM product_images i JOIN products p ON p.id = i.product_id AND p.is_active = 1
      WHERE i.product_id IN (SELECT value FROM json_each(${JSON.stringify(keys)}))
        AND i.url NOT LIKE '/api/%'
      ORDER BY i.product_id, i.is_primary DESC, i.sort_order, i.created_at, i.id
    `;
    for (const row of rows) {
      const id = String(row.product_id);
      const color = colorKey(row.color_variant ?? null);
      const product = exact.get(id) ?? new Map<string, Media>();
      if (product.has(color)) continue;
      const candidates = row.media_type === "video" ? [row.thumbnail_url] : [row.thumbnail_url, row.url];
      const url = candidates.map((value) => storefrontProductImage(typeof value === "string" ? value : null, process.env.R2_PUBLIC_BASE_URL, id))
        .find((value) => value && /\.(jpe?g|png|webp|avif|gif|img)$/i.test(value));
      if (!url) continue;
      product.set(color, { image_url: url, image_alt: row.alt_text ?? null });
      exact.set(id, product);
    }
  }
  return (id: string, color: string | null): Media => {
    const images = exact.get(id);
    return images?.get(colorKey(color)) ?? images?.get("") ?? covers.get(id) ?? { image_url: null, image_alt: null };
  };
}
