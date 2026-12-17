import "server-only";
import { garmentView, type PhotoView } from "@/lib/garment-view";
import { getDatabase } from "./client";
import { registerPublishedProductImageWith, reorderProductImagesWith, setPrimaryProductImageWith } from "@/lib/admin/product-gallery-queries";
import {
  productImageInputSchema,
  productImageUpdateSchema,
  type ProductImageInput,
  type ProductImageMediaType,
  type ProductImageUpdate,
} from "@/schemas/product-images";

export type ProductImage = {
  id: string;
  product_id: string;
  media_type: ProductImageMediaType;
  garment_view?: PhotoView | null;
  url: string;
  thumbnail_url: string | null;
  alt_text: string | null;
  color_variant: string | null;
  sort_order: number;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
};

type ProductImageRow = Omit<ProductImage, "is_primary"> & { is_primary: 0 | 1 };

function parseRow(row: ProductImageRow): ProductImage {
  return { ...row, is_primary: row.is_primary === 1 };
}

export async function getProductImages(productId: string): Promise<ProductImage[]> {
  const db = getDatabase();
  const rows = await db`
    SELECT * FROM product_images
    WHERE product_id = ${productId}
    ORDER BY sort_order ASC, created_at ASC, id ASC
  `;
  return rows.map(parseRow);
}

export async function getProductImageById(productId: string, imageId: string): Promise<ProductImage | null> {
  const db = getDatabase();
  const [row] = await db`
    SELECT * FROM product_images WHERE product_id = ${productId} AND id = ${imageId}
  `;
  return row ? parseRow(row) : null;
}

export async function createProductImage(input: ProductImageInput): Promise<ProductImage> {
  const values = productImageInputSchema.parse(input);
  const db = getDatabase();
  const [row] = await db`
    INSERT INTO product_images (
      id, product_id, media_type, url, thumbnail_url, alt_text, color_variant, sort_order, is_primary, garment_view
    )
    VALUES (
      ${crypto.randomUUID()}, ${values.product_id}, ${values.media_type}, ${values.url},
      ${values.thumbnail_url ?? null}, ${values.alt_text ?? null}, ${values.color_variant ?? null},
      ${values.sort_order}, ${values.is_primary ? 1 : 0}, ${values.garment_view ?? garmentView(values)}
    )
    RETURNING *
  `;
  if (!row) throw new Error("Product image was not created");
  return parseRow(row);
}

export async function updateProductImage(
  productId: string,
  imageId: string,
  input: ProductImageUpdate,
): Promise<ProductImage | null> {
  const values = productImageUpdateSchema.parse(input);
  const db = getDatabase();
  const [row] = await db`
    UPDATE product_images SET
      media_type = COALESCE(${values.media_type ?? null}, media_type),
      garment_view = CASE WHEN COALESCE(${values.media_type ?? null}, media_type) = 'image'
        THEN COALESCE(${values.garment_view ?? null}, garment_view, 'detail') ELSE NULL END,
      url = COALESCE(${values.url ?? null}, url),
      thumbnail_url = CASE WHEN ${values.thumbnail_url !== undefined ? 1 : 0}
        THEN ${values.thumbnail_url ?? null} ELSE thumbnail_url END,
      alt_text = CASE WHEN ${values.alt_text !== undefined ? 1 : 0}
        THEN ${values.alt_text ?? null} ELSE alt_text END,
      color_variant = CASE WHEN ${values.color_variant !== undefined ? 1 : 0}
        THEN ${values.color_variant ?? null} ELSE color_variant END,
      sort_order = COALESCE(${values.sort_order ?? null}, sort_order),
      is_primary = COALESCE(${values.is_primary === undefined ? null : values.is_primary ? 1 : 0}, is_primary),
      updated_at = datetime('now')
    WHERE product_id = ${productId} AND id = ${imageId}
    RETURNING *
  `;
  return row ? parseRow(row) : null;
}

/** Deletes the gallery record only; it does not mutate R2 storage. */
export async function deleteProductImage(productId: string, imageId: string): Promise<boolean> {
  const db = getDatabase();
  const [row] = await db`
    DELETE FROM product_images WHERE product_id = ${productId} AND id = ${imageId} RETURNING id
  `;
  return Boolean(row);
}

export function reorderProductImages(productId: string, imageIds: string[]) {
  return reorderProductImagesWith(getDatabase(), productId, imageIds);
}

export function setPrimaryProductImage(productId: string, imageId: string) {
  return setPrimaryProductImageWith(getDatabase(), productId, imageId);
}

export async function registerPublishedProductImage(input: ProductImageInput): Promise<ProductImage | null> {
  const row = await registerPublishedProductImageWith(getDatabase(), input);
  return row ? parseRow(row as ProductImageRow) : null;
}
