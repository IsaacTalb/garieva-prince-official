import "server-only";
import { getDatabase } from "./client";
import { publicProductSchema, type PublicProduct } from "@/schemas/catalog";

function publicMediaUrl(key: unknown): string | null {
 const base = process.env.R2_PUBLIC_BASE_URL;
 if (!base || typeof key !== "string" || !/^product\/[a-zA-Z0-9_-]+\/[a-f0-9-]+\.webp$/.test(key)) return null;
 try { const url = new URL(base); if (url.protocol !== "https:") return null; return `${base.replace(/\/$/, "")}/${key}`; } catch { return null; }
}
async function firstPublishedMedia(ids: string[]) {
 const rows = await getDatabase()`SELECT product_id, object_key, alt_text FROM (
  SELECT pm.product_id, pm.object_key, pm.alt_text,
    ROW_NUMBER() OVER (PARTITION BY pm.product_id ORDER BY COALESCE(pm.position,0), pm.id) AS rank
  FROM product_media pm JOIN products p ON p.id=pm.product_id
  WHERE p.is_active=1 AND pm.product_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
 ) WHERE rank=1`;
 return new Map(rows.map(row => [String(row.product_id), { image_url: publicMediaUrl(row.object_key), image_alt: row.alt_text ?? null }]));
}

export async function getPublishedProducts(search = ""): Promise<PublicProduct[]> {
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
    LIMIT 48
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

  const media = await firstPublishedMedia([String(row.id)]);
  return {
    ...publicProductSchema.parse({
      ...row,
      ...(media.get(String(row.id)) ?? { image_url: null, image_alt: null }),
    }),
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
