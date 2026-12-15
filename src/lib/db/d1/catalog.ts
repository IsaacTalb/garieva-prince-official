import "server-only";
import { getDatabase } from "./client";
import { publicProductSchema, type PublicProduct } from "@/schemas/catalog";
import { legacyProductAssetUrl, storefrontProductImage } from "@/components/storefront/product-detail-data";

const isStillAsset = (url: string) => /\.(?:jpe?g|png|webp|avif|img)$/i.test(url);

export async function firstPublishedMedia(ids: string[], legacyOnly = false) {
 if (!ids.length) return new Map<string, { image_url: string | null; image_alt: string | null }>();
 const rows = await getDatabase()`SELECT product_id, object_key, alt_text FROM (
  SELECT pm.product_id, pm.object_key, pm.alt_text,
    ROW_NUMBER() OVER (PARTITION BY pm.product_id ORDER BY COALESCE(pm.position,0), pm.id) AS rank
  FROM product_media pm JOIN products p ON p.id=pm.product_id
  WHERE p.is_active=1 AND pm.product_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
 ) WHERE rank<=12 ORDER BY product_id, rank`;
 const publicBase = process.env.R2_PUBLIC_BASE_URL;
 const media = new Map<string, { image_url: string | null; image_alt: string | null }>();
 for (const row of rows) {
  const id = String(row.product_id);
  if (media.has(id) || typeof row.object_key !== "string") continue;
  const url = legacyProductAssetUrl(row.object_key, publicBase, id);
  if (url && isStillAsset(url)) media.set(id, { image_url: url, image_alt: row.alt_text ?? null });
 }
 if (legacyOnly) return media;
 const gallery = await getDatabase()`
  SELECT product_id, url, thumbnail_url, alt_text, media_type
  FROM product_images
  WHERE product_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
    AND url NOT LIKE '/api/%'
  ORDER BY product_id, is_primary DESC, sort_order, created_at, id
 `;
 const picked = new Set<string>();
 for (const row of gallery) {
  const id = String(row.product_id);
  if (picked.has(id)) continue;
  const variants = row.media_type === "image" ? [row.thumbnail_url, row.url] : [row.thumbnail_url];
  const url = variants.map((asset) => storefrontProductImage(typeof asset === "string" ? asset : null, publicBase, id))
    .find((asset) => asset && isStillAsset(asset));
  if (!url) continue;
  media.set(id, { image_url: url, image_alt: typeof row.alt_text === "string" ? row.alt_text : null });
  picked.add(id);
 }
 return media;
}

export async function getPublishedProducts(search = "", options: { limit?: number; offset?: number } = {}): Promise<PublicProduct[]> {
  const requested = options.limit ?? 48;
  const limit = Number.isFinite(requested) ? Math.min(48, Math.max(1, Math.trunc(requested))) : 48;
  const offset = Number.isSafeInteger(options.offset) ? Math.max(0, options.offset ?? 0) : 0;
  const db = getDatabase();
  const term = search.trim().slice(0, 120);
  const rows = await db`
    SELECT id, name, slug, COALESCE(description, '') AS description
    FROM products
    WHERE is_active = 1
      AND (
        ${term} = ''
        OR lower(name) LIKE lower(${"%" + term + "%"})
        OR lower(COALESCE(description, '')) LIKE lower(${"%" + term + "%"})
      )
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  `;

  const media = await firstPublishedMedia(rows.map(row => String(row.id)));
  return rows.map((row) =>
    publicProductSchema.parse({
      ...row,
      ...(media.get(String(row.id)) ?? { image_url: null, image_alt: null }),
    })
  );
}

export async function getPublishedProductBySlug(
  slug: string
): Promise<PublicProduct | null> {
  const db = getDatabase();
  const [row] = await db`
    SELECT id, name, slug, COALESCE(description, '') AS description
    FROM products
    WHERE is_active = 1 AND slug = ${slug}
    LIMIT 1
  `;

  if (!row) return null;

  const media = await firstPublishedMedia([String(row.id)]);
  return publicProductSchema.parse({
    ...row,
    ...(media.get(String(row.id)) ?? { image_url: null, image_alt: null }),
  });
}

export async function getPublishedProductDetailsBySlug(slug: string): Promise<
  | (PublicProduct & {
      stock: number;
      price: number;
      variants: {
        id: string;
        size: string | null;
        colorName: string | null;
        colorHex: string | null;
        stock: number;
        price: number;
      }[];
    })
  | null
> {
  const db = getDatabase();
  const rows = await db`
    SELECT p.id, p.name, p.slug, COALESCE(p.description, '') AS description,
           p.stock, p.price, v.id AS variant_id, v.size, v.color_name, v.color_hex, v.stock AS variant_stock, COALESCE(v.price,p.price) AS variant_price
    FROM products p
    LEFT JOIN product_variants v ON v.product_id = p.id AND v.is_active = 1
    WHERE p.is_active = 1 AND p.slug = ${slug}
    ORDER BY v.created_at, v.id
  `;
  const [row] = rows;
  if (!row) return null;

  // The product detail route loads its full gallery independently.
  return {
    ...publicProductSchema.parse({ ...row, image_url: null, image_alt: null }),
    stock: Number(row.stock),
    price: Number(row.price),
    variants: rows
      .filter((variant) => variant.variant_id != null)
      .map((variant) => ({
        id: String(variant.variant_id),
        size: variant.size == null ? null : String(variant.size),
        colorName: variant.color_name == null ? null : String(variant.color_name),
        colorHex: variant.color_hex == null ? null : String(variant.color_hex),
        stock: Number(variant.variant_stock),
        price: Number(variant.variant_price),
      })),
  };
}
