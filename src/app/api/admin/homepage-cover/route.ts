import { adminError, adminMutation } from "@/lib/admin/api-response";
import { isCrossOriginWrite } from "@/lib/auth/request-origin";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { assertSiteAssetReady } from "@/lib/admin/site-media";
import { MediaError } from "@/lib/admin/product-gallery-validation";
import { getHomepageCover, saveHomepageCover, getComingSoonSettings, writeComingSoonSettings, stopComingSoonSettings } from "@/lib/db/d1/homepage-cover";
import { homepageCoverSchema, comingSoonCommandSchema } from "@/schemas/homepage-cover";
import { siteAssetPath } from "@/schemas/site-media";

function deniesOrigin(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  return isCrossOriginWrite(request.method, request.headers, host ? `${url.protocol}//${host}` : url.origin);
}

export async function PUT(request: Request) {
  if (deniesOrigin(request)) return adminError("Cross-origin request denied.", 403);
  try {
    const admin = await requireAdmin();
    const parsed = homepageCoverSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return adminError("Choose a supported file for the homepage cover.", 400);
    }

    const current = await getHomepageCover();
    if (!current.available) {
      return adminError("Apply the homepage cover migration before saving.", 503);
    }

    if (parsed.data.mode === "countdown") return adminError("Use the Coming Soon editor to publish a countdown.", 400);
    if (parsed.data.mode === "media") {
      const { mediaUrl, mediaType, posterUrl } = parsed.data;
      const previous = current.fallbackSettings.mode === "media" ? current.fallbackSettings : null;
      if (siteAssetPath(mediaUrl)) {
        if (!mediaType) return adminError("Choose a supported file for the brand cover.", 400);
        await assertSiteAssetReady(mediaUrl, mediaType);
      } else if (mediaUrl !== previous?.mediaUrl || mediaType !== previous?.mediaType) {
        return adminError("Upload a brand cover instead of pasting a media URL.", 400);
      }
      if (posterUrl && siteAssetPath(posterUrl)) await assertSiteAssetReady(posterUrl, "image");
      else if (posterUrl && posterUrl !== previous?.posterUrl) return adminError("Upload a still image instead of pasting a URL.", 400);
    }
    await saveHomepageCover(parsed.data);
    return adminMutation({
      admin_user_id: admin.id, action: "updated", entity_type: "homepage_cover", entity_id: "1",
      summary: "Updated the homepage cover.",
    }, "Homepage cover updated.");
  } catch (error) {
    if (error instanceof AccessError || error instanceof MediaError) {
      return adminError(error.message, error.status);
    }
    console.error("Homepage cover save failed.");
    return adminError("The homepage cover could not be saved.", 500);
  }
}

export async function POST(request: Request) {
  if (deniesOrigin(request)) return adminError("Cross-origin request denied.", 403);
  try {
    const admin = await requireAdmin();
    const parsed = comingSoonCommandSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return adminError("Check the heading, launch date and uploaded cover.", 400);
    if (!(await getComingSoonSettings()).available) return adminError("Apply the Coming Soon settings migration first.", 503);
    const input = parsed.data;
    if (input.action === "save_draft" || input.action === "publish") {
      const { settings } = input;
      if (Boolean(settings.mediaUrl) !== Boolean(settings.mediaType)) return adminError("Select an uploaded cover and media type.", 400);
      if (settings.mediaUrl && settings.mediaType) await assertSiteAssetReady(settings.mediaUrl, settings.mediaType);
      if (input.action === "publish" && Date.parse(settings.launchAt) <= Date.now()) {
        return adminError("Choose a future launch date and time before publishing.", 400);
      }
      await writeComingSoonSettings(settings, input.action === "publish");
    } else {
      await stopComingSoonSettings(input.action === "delete");
    }
    const message = ({ save_draft: "Coming Soon draft saved.", publish: "Coming Soon published.",
      unpublish: "Coming Soon unpublished.", delete: "Coming Soon settings deleted." })[input.action];
    return adminMutation({ admin_user_id: admin.id, action: input.action === "delete" ? "deleted" : "updated",
      entity_type: "homepage_coming_soon", entity_id: "1", summary: message }, message);
  } catch (error) {
    if (error instanceof AccessError || error instanceof MediaError) return adminError(error.message, error.status);
    return adminError("Could not update Coming Soon settings.", 503);
  }
}
