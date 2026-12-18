import "server-only";
import { browserFacingRequestOrigin, isCrossOriginWrite } from "@/lib/auth/request-origin";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { createAdminActivityLog } from "@/lib/db/d1/activity_log";
import { getDatabase } from "@/lib/db/d1/client";

import { MediaError, productIdSchema } from "@/lib/admin/product-gallery-validation";
export { canonicalPublicUrl, isAssetMime, limitedBytes, maxProductAssetBytes, MediaError,
  mediaMutation, previewPath, validateAsset } from "@/lib/admin/product-gallery-validation";

export function mediaResponse(success: boolean, message: string, data: unknown = null, status = 200) {
  return Response.json({ success, message, data }, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function mediaFailure(error: unknown) {
  if (error instanceof AccessError) return mediaResponse(false, "Administrator access is required.", null, error.status);
  if (error instanceof MediaError) return mediaResponse(false, error.message, null, error.status);
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if (/UNIQUE constraint failed: index ['"]idx_product_garment_side['"]/i.test(cause.message)) {
      return mediaResponse(false, "This color already has that view. Change the existing photo to Detail first.", null, 409);
    }
  }
  console.error("Product gallery operation failed.");
  return mediaResponse(false, "Could not complete the gallery operation.", null, 500);
}

export async function authorizeMedia(productId: string, request?: Request) {
  const actor = await requireAdmin();
  if (request) {
    if (isCrossOriginWrite(request.method, request.headers, browserFacingRequestOrigin(request.url, request.headers))) {
      throw new MediaError("Cross-origin request denied.", 403);
    }
  }
  if (!productIdSchema.safeParse(productId).success) throw new MediaError("Invalid product.", 400);
  const db = getDatabase();
  const [product] = await db`SELECT name, is_active FROM products WHERE id = ${productId} AND catalog_removed_at IS NULL`;
  if (!product) throw new MediaError("Product not found.", 404);
  return { actorId: actor.id, name: String(product.name), isActive: Number(product.is_active) === 1, db };
}

export async function logProductMedia(
  actorId: string,
  action: "created" | "updated" | "deleted",
  imageId: string,
  summary: string,
): Promise<boolean> {
  try {
    await createAdminActivityLog({ admin_user_id: actorId, action, entity_type: "product_image", entity_id: imageId, summary: summary.slice(0, 500) });
    return true;
  } catch {
    console.error("Product gallery changed but the activity log could not be written.");
    return false;
  }
}
