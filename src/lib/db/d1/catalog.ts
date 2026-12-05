import "server-only";
import { getDatabase } from "./client";
import { publicProductSchema, type PublicProduct } from "@/schemas/catalog";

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

  return rows.map((row) =>
    publicProductSchema.parse({
      ...row,
      image_url: null,
      image_alt: null,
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

  return publicProductSchema.parse({
    ...row,
    image_url: null,
    image_alt: null,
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
        stock: number;
        price: number;
      }[];
    })
  | null
> {
  const db = getDatabase();
  const rows = await db`
    SELECT p.id, p.name, p.slug, COALESCE(p.description, '') AS description,
           p.stock, p.price, v.id AS variant_id, v.size, v.color_name, v.stock AS variant_stock, COALESCE(v.price,p.price) AS variant_price
    FROM products p
    LEFT JOIN product_variants v ON v.product_id = p.id AND v.is_active = 1
    WHERE p.is_active = 1 AND p.slug = ${slug}
    ORDER BY v.created_at, v.id
  `;
  const [row] = rows;
  if (!row) return null;

  return {
    ...publicProductSchema.parse({
      ...row,
      image_url: null,
      image_alt: null,
    }),
    stock: Number(row.stock),
    price: Number(row.price),
    variants: rows
      .filter((variant) => variant.variant_id != null)
      .map((variant) => ({
        id: String(variant.variant_id),
        size: variant.size == null ? null : String(variant.size),
        colorName: variant.color_name == null ? null : String(variant.color_name),
        stock: Number(variant.variant_stock),
        price: Number(variant.variant_price),
      })),
  };
}
