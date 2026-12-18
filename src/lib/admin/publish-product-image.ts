import "server-only";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getDatabase } from "@/lib/db/d1/client";
import { getProductImageById } from "@/lib/db/d1/product_images";
import { getR2, getPrivateR2BucketName } from "@/lib/r2/client";
import { publishedProductKey } from "@/lib/r2/public-product-assets";
import { isAssetMime, limitedBytes, maxProductAssetBytes, MediaError, previewPath, privateGalleryObjectKey } from "./product-gallery-validation";
import { prepareProductMedia } from "./prepare-product-media";

export async function publishProductImageDraft(productId: string, imageId: string, actorId: string, productName: string) {
  const db = getDatabase();
  const draft = previewPath(productId, imageId);
  const [record] = await db`
    SELECT stage.object_key, stage.content_type, stage.byte_length, image.url, image.media_type
    FROM product_media_staging stage
    JOIN product_images image ON image.id = stage.id AND image.product_id = stage.product_id
    WHERE stage.product_id = ${productId} AND stage.id = ${imageId} AND stage.state = 'ready'
  `;
  if (!record) throw new MediaError("Private gallery file not found.", 404);
  if (publishedProductKey(record.url, process.env.R2_PUBLIC_BASE_URL, productId)) return getProductImageById(productId, imageId);
  const mime = typeof record.content_type === "string" ? record.content_type : undefined;
  if (!isAssetMime(mime)) throw new MediaError("This private file format is not supported.", 415);
  const originalKey = String(record.object_key);
  const asset = privateGalleryObjectKey(productId, imageId, mime, originalKey);
  if (record.url !== draft || !asset || record.media_type !== asset.media) {
    throw new MediaError("Private gallery file not found.", 404);
  }

  let bytes: Uint8Array;
  try {
    const source = await getR2().send(new GetObjectCommand({ Bucket: getPrivateR2BucketName(), Key: originalKey }));
    if (!source.Body || source.ContentType !== mime || !source.ContentLength
      || source.ContentLength !== Number(record.byte_length) || source.ContentLength > maxProductAssetBytes) {
      throw new Error("Private file metadata mismatch");
    }
    const body = new Response(source.Body.transformToWebStream());
    bytes = await limitedBytes(body, maxProductAssetBytes);
    if (bytes.byteLength !== source.ContentLength) throw new Error("Private file size mismatch");
  } catch { throw new MediaError("Could not read the original draft from private storage. It was not changed.", 503); }
  const media = await prepareProductMedia(productId, imageId, bytes, mime);

  await db.batch([
    {
      query: `INSERT INTO admin_activity_log (id,admin_user_id,action,entity_type,entity_id,summary)
        SELECT ?,?,'updated','product_image',id,? FROM product_images WHERE product_id=? AND id=? AND url=?`,
      params: [crypto.randomUUID(), actorId, `Published gallery media for ${productName}`.slice(0, 500), productId, imageId, draft],
    },
    {
      query: `UPDATE product_images SET url=?, thumbnail_url=COALESCE(thumbnail_url, ?),
        updated_at=datetime('now') WHERE product_id=? AND id=? AND url=?`,
      params: [media.url, media.thumbnail_url, productId, imageId, draft],
    },
  ]);
  const result = await getProductImageById(productId, imageId);
  if (result?.url !== media.url) throw new MediaError("The gallery changed during publication. Reload it and try again.", 409);
  return result;
}
