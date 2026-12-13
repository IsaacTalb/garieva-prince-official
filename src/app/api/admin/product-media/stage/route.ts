import { PutObjectCommand } from "@aws-sdk/client-s3";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { getR2, getR2Configuration } from "@/lib/r2/client";
import { stageProductImage } from "@/lib/admin/media-staging";
export async function POST(request: Request) {
 try {
  return await stageProductImage(request, {
   authorize: requireAdmin,
   reserve: async r => {
    const [changes] = await getDatabase().batch([{ query: `INSERT INTO product_media_staging (id,product_id,actor_user_id,object_key,content_type,byte_length,state)
      SELECT ?,?,?,?,?,?,'reserved' WHERE EXISTS (SELECT 1 FROM products WHERE id=?)
      AND (SELECT COUNT(*) FROM product_media_staging WHERE product_id=? AND state IN ('reserved','ready')) < 20
      AND (SELECT COUNT(*) FROM product_media_staging WHERE actor_user_id=? AND datetime(created_at)>datetime('now','-1 minute')) < 10`,
      params: [r.id,r.productId,r.actorId,r.key,r.contentType,r.size,r.productId,r.productId,r.actorId] }]);
    return changes === 1;
   },
   put: async (key, type, bytes) => { await getR2().send(new PutObjectCommand({ Bucket: getR2Configuration().R2_PRIVATE_BUCKET_NAME, Key: key, ContentType: type, Body: bytes, CacheControl: "private, no-store" })); },
   mark: async (id, state) => { await getDatabase()`UPDATE product_media_staging SET state=${state} WHERE id=${id}`; },
  });
 } catch (error) {
  return Response.json({ error: error instanceof AccessError ? "Admin access required" : "Media staging unavailable" }, { status: error instanceof AccessError ? error.status : 503, headers: { "Cache-Control": "no-store" } });
 }
}
