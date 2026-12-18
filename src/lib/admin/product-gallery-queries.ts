import "server-only";
import { garmentView } from "@/lib/garment-view";
import { productImageInputSchema, type ProductImageInput } from "@/schemas/product-images";

type ProductGalleryDatabase = (strings: TemplateStringsArray, ...values: unknown[]) =>
  Record<string, unknown>[] | Promise<Record<string, unknown>[]>;

/** Replace the product's order as one D1 statement. Reject incomplete or stale ID sets. */
export async function reorderProductImagesWith(db: ProductGalleryDatabase, productId: string, imageIds: string[]): Promise<boolean> {
  if (!imageIds.length || imageIds.length > 100 || new Set(imageIds).size !== imageIds.length) return false;
  const order = JSON.stringify(imageIds);
  const rows = await db`
    UPDATE product_images
    SET sort_order = (
      SELECT CAST(entry.key AS INTEGER) FROM json_each(${order}) AS entry WHERE entry.value = product_images.id
    ), updated_at = datetime('now')
    WHERE product_id = ${productId}
      AND (SELECT COUNT(*) FROM product_images WHERE product_id = ${productId}) = ${imageIds.length}
      AND NOT EXISTS (
        SELECT 1 FROM json_each(${order}) AS entry
        WHERE NOT EXISTS (
          SELECT 1 FROM product_images AS owned WHERE owned.product_id = ${productId} AND owned.id = entry.value
        )
      )
    RETURNING id
  `;
  return rows.length === imageIds.length;
}

/** Switch the primary without a read/write window or affecting another product. */
export async function setPrimaryProductImageWith(db: ProductGalleryDatabase, productId: string, imageId: string): Promise<boolean> {
  const rows = await db`
    UPDATE product_images
    SET is_primary = CASE WHEN id = ${imageId} THEN 1 ELSE 0 END, updated_at = datetime('now')
    WHERE product_id = ${productId}
      AND (id = ${imageId} OR is_primary = 1)
      AND EXISTS (
        SELECT 1 FROM product_images AS candidate
        WHERE candidate.product_id = ${productId} AND candidate.id = ${imageId}
      )
    RETURNING id
  `;
  return rows.some((row) => row.id === imageId);
}

/** Attach vetted public media once, without a count/duplicate lookup race. */
export async function registerPublishedProductImageWith(db: ProductGalleryDatabase, input: ProductImageInput): Promise<Record<string, unknown> | null> {
  const value = productImageInputSchema.parse(input);
  const [row] = await db`
    INSERT INTO product_images (id, product_id, media_type, url, thumbnail_url, alt_text, color_variant, garment_view, sort_order)
    SELECT ${crypto.randomUUID()}, ${value.product_id}, ${value.media_type}, ${value.url},
      ${value.thumbnail_url ?? null}, ${value.alt_text ?? null}, ${value.color_variant ?? null}, ${value.garment_view ?? garmentView(value)},
      (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM product_images WHERE product_id = ${value.product_id})
    WHERE EXISTS (SELECT 1 FROM products WHERE id = ${value.product_id})
      AND (SELECT COUNT(*) FROM product_images WHERE product_id = ${value.product_id}) < 100
      AND NOT EXISTS (SELECT 1 FROM product_images WHERE product_id = ${value.product_id} AND url = ${value.url})
    RETURNING *
  `;
  return row ?? null;
}

// The old private staging form saved bytes without creating a gallery row.
export async function listRestorableProductDrafts(db: ProductGalleryDatabase, productId: string) {
  return await db`
    SELECT stage.id, stage.content_type, stage.byte_length, stage.created_at FROM product_media_staging stage
    WHERE stage.product_id=${productId} AND stage.state='ready'
      AND stage.object_key='product-staging/' || stage.product_id || '/' || stage.id
      AND stage.content_type IN ('image/jpeg','image/png','image/webp')
      AND NOT EXISTS (SELECT 1 FROM product_images WHERE product_id=stage.product_id AND id=stage.id)
      AND NOT EXISTS (SELECT 1 FROM product_media WHERE product_id=stage.product_id
        AND object_key='product/' || stage.product_id || '/' || stage.id || '.webp')
      AND NOT EXISTS (SELECT 1 FROM admin_activity_log WHERE entity_type='product_image' AND entity_id=stage.id AND action='deleted')
    ORDER BY stage.created_at, stage.id LIMIT 20
  `;
}
