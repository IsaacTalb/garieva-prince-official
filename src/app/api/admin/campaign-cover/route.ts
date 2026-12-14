import { z } from "zod";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { isCrossOriginWrite } from "@/lib/auth/request-origin";
import { createAdminActivityLog } from "@/lib/db/d1/activity_log";
import { getCampaignCover, saveCampaignCover } from "@/lib/db/d1/campaign-covers";
import { getR2Configuration } from "@/lib/r2/client";
import { campaignCoverSchema, campaignKindSchema, isCampaignCoverOnPublicCdn } from "@/schemas/campaign-cover";

const requestSchema = z.strictObject({
  kind: campaignKindSchema,
  id: z.string().min(1).max(128),
  cover: campaignCoverSchema.nullable(),
});

function reply(success: boolean, message: string, status = 200) {
  return Response.json({ success, message, data: null }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (isCrossOriginWrite(request.method, request.headers, host ? `${url.protocol}//${host}` : url.origin)) {
    return reply(false, "Cross-origin request denied.", 403);
  }
  try {
    const actor = await requireAdmin();
    const parsed = requestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return reply(false, "Check the media URL and focal point.", 400);
    const { kind, id, cover } = parsed.data;
    if (cover && !isCampaignCoverOnPublicCdn(cover.media_url, getR2Configuration().R2_PUBLIC_BASE_URL)) {
      return reply(false, "Choose an already published asset from the configured public media CDN.", 400);
    }
    const previous = await getCampaignCover(kind, id);
    if (!await saveCampaignCover(kind, id, cover)) return reply(false, "No campaign cover was changed.", 404);
    const message = cover ? "Campaign cover saved." : "Campaign cover removed.";
    try {
      await createAdminActivityLog({
        admin_user_id: actor.id, action: cover ? (previous ? "updated" : "created") : "deleted", entity_id: id,
        entity_type: kind === "collections" ? "collection_cover" : "drop_cover", summary: message,
      });
    } catch {
      return reply(true, `${message} The activity log could not be updated.`);
    }
    return reply(true, message);
  } catch (error) {
    if (error instanceof AccessError) return reply(false, error.message, error.status);
    return reply(false, "Campaign cover storage is unavailable. Check the CMS migration and public media configuration.", 503);
  }
}
