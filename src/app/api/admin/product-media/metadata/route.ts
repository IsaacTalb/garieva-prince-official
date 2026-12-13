import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { updateProductMediaMetadata } from "@/lib/admin/media-metadata";
export async function PATCH(request: Request) {
 try {
  const actor = await requireAdmin();
  const updated = await updateProductMediaMetadata(getDatabase(), actor.id, await request.json());
  return Response.json({ updated }, { status: updated ? 200 : 404, headers: { "Cache-Control": "no-store" } });
 } catch (error) { return Response.json({ error: "Unable to update media" }, { status: error instanceof AccessError ? error.status : 400 }); }
}
