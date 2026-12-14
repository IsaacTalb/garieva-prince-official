import { adminError, adminMutation } from "@/lib/admin/api-response";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { updateProductMediaMetadata } from "@/lib/admin/media-metadata";
export async function PATCH(request: Request) {
 try {
  const actor = await requireAdmin();
  const input: unknown = await request.json();
  const updated = await updateProductMediaMetadata(getDatabase(), actor.id, input);
  if (!updated) return adminError("Media record was not found.", 404);
  const mediaId = (input as { mediaId: number }).mediaId;
  return adminMutation({
    admin_user_id: actor.id, action: "updated", entity_type: "product_media", entity_id: String(mediaId),
    summary: "Updated product media metadata.",
  }, "Product media updated.", { updated });
 } catch (error) { return adminError(error instanceof AccessError ? error.message : "Unable to update media.", error instanceof AccessError ? error.status : 400); }
}
