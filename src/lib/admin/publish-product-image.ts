import "server-only";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getDatabase } from "@/lib/db/d1/client";
import { getProductImageById } from "@/lib/db/d1/product_images";
import { getR2, getR2Configuration } from "@/lib/r2/client";
import { maxProductAssetBytes, MediaError, previewPath } from "./product-gallery-validation";
import { normalizeProductImage, publicationPlan, type ProductImageTransforms } from "./product-image-transform";

export async function publishProductImageDraft(productId: string, imageId: string, actorId: string, productName: string) {
  const db = getDatabase();
  const config = getR2Configuration();
  const draft = previewPath(productId, imageId);
  const [record] = await db`
    SELECT stage.object_key, stage.content_type, stage.byte_length, image.url, image.media_type
    FROM product_media_staging stage
    JOIN product_images image ON image.id = stage.id AND image.product_id = stage.product_id
    WHERE stage.product_id = ${productId} AND stage.id = ${imageId} AND stage.state = 'ready'
  `;
  if (!record) throw new MediaError("Private gallery image not found.", 404);

  const plan = publicationPlan(productId, imageId, record.content_type, config.R2_PUBLIC_BASE_URL);
  if (record.url === plan.url) return getProductImageById(productId, imageId);
  if (record.url !== draft || record.object_key !== plan.originalKey
    || record.media_type !== (plan.animated ? "gif" : "image")) throw new MediaError("Private gallery image not found.", 404);

  let binding: ProductImageTransforms | undefined;
  try {
    binding = (getCloudflareContext().env as { IMAGES?: ProductImageTransforms }).IMAGES;
  } catch { /* The local Next server does not necessarily have Worker bindings. */ }
  if (!binding) throw new MediaError("Photo processing is unavailable. The original is still private.", 503);
  const r2 = getR2();
  let source;
  try {
    source = await r2.send(new GetObjectCommand({ Bucket: config.R2_PRIVATE_BUCKET_NAME, Key: plan.originalKey }));
  } catch { throw new MediaError("Could not read the original photo. It was not published.", 503); }
  if (!source.Body || source.ContentType !== record.content_type || source.ContentLength !== Number(record.byte_length)
    || !source.ContentLength || source.ContentLength > maxProductAssetBytes) {
    throw new MediaError("The original photo could not be verified. It was not published.", 409);
  }
  let output: Uint8Array;
  let poster: Uint8Array | null = null;
  try {
    const stream = source.Body.transformToWebStream();
    if (plan.poster) {
      const [motion, still] = stream.tee();
      [output, poster] = await Promise.all([
        normalizeProductImage(binding, motion, true), normalizeProductImage(binding, still, false),
      ]);
    } else {
      output = await normalizeProductImage(binding, stream, false);
    }
  } catch { throw new MediaError("Could not process this photo. Try a smaller JPEG, PNG, WebP, or GIF. The original is still private.", 422); }
  try {
    const put = (key: string, body: Uint8Array) => r2.send(new PutObjectCommand({
      Bucket: config.R2_PUBLIC_BUCKET_NAME, Key: key, Body: body,
      ContentType: "image/webp", ContentLength: body.byteLength,
      CacheControl: "public, max-age=31536000, immutable",
    }));
    const save = async (key: string, body: Uint8Array) => {
      await put(key, body);
      const stored = await r2.send(new HeadObjectCommand({ Bucket: config.R2_PUBLIC_BUCKET_NAME, Key: key }));
      if (stored.ContentType !== "image/webp" || stored.ContentLength !== body.byteLength) {
        throw new Error("Processed public photo could not be verified");
      }
    };
    await Promise.all([save(plan.key, output), plan.poster && poster ? save(plan.poster.key, poster) : null]);
  } catch { throw new MediaError("Could not save the processed photo to public media. The original is still private.", 503); }

  // Update the existing row in place to preserve order, primary status, tags and alt text.
  // D1 executes the guarded audit and update together. A duplicate retry does not audit twice.
  await db.batch([
    {
      query: `INSERT INTO admin_activity_log (id,admin_user_id,action,entity_type,entity_id,summary)
        SELECT ?,?,'updated','product_image',id,? FROM product_images WHERE product_id=? AND id=? AND url=?`,
      params: [crypto.randomUUID(), actorId, `Published gallery image for ${productName}`.slice(0, 500), productId, imageId, draft],
    },
    {
      query: `UPDATE product_images SET url=?, thumbnail_url=COALESCE(thumbnail_url, ?),
        updated_at=datetime('now') WHERE product_id=? AND id=? AND url=?`,
      params: [plan.url, plan.poster?.url ?? null, productId, imageId, draft],
    },
  ]);
  const result = await getProductImageById(productId, imageId);
  if (result?.url !== plan.url) throw new MediaError("The gallery changed during publication. Reload it and try again.", 409);
  return result;
}
