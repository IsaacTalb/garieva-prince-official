import { getCloudflareContext } from "@opennextjs/cloudflare";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { isCrossOriginWrite } from "@/lib/auth/request-origin";
import { getDatabase } from "@/lib/db/d1/client";
import { normalizedSiteUpload as normalize } from "@/lib/admin/site-media-upload";
import { limitedBytes, maxProductAssetBytes, MediaError, validateAsset } from "@/lib/admin/product-gallery-validation";
import { putPublicProductFile } from "@/lib/r2/product-media-bucket";
import { siteAssetPath, siteMediaPrefix } from "@/schemas/site-media";
import type { ProductImageTransforms } from "@/lib/admin/product-image-transform";

const respond = (success: boolean, message: string, status: number, data: unknown = null) =>
  Response.json({ success, message, data }, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (isCrossOriginWrite(request.method, request.headers, host ? `${url.protocol}//${host}` : url.origin)) {
    return respond(false, "Cross-origin request denied.", 403);
  }
  try {
    const actor = await requireAdmin();
    const bytes = await limitedBytes(request, maxProductAssetBytes);
    const file = validateAsset(bytes, request.headers.get("content-type")?.toLowerCase() ?? null);
    if (!file) throw new MediaError("Choose a valid JPG, PNG, WebP, GIF, MP4 or WebM file.", 415);
    const id = crypto.randomUUID();
    const path = `${siteMediaPrefix}${id}.${file.media === "video" ? file.extension : "webp"}`;
    const asset = siteAssetPath(path);
    if (!asset) throw new Error("Could not allocate asset");
    const db = getDatabase();
    const [reserved] = await db`
      INSERT INTO site_media (id, actor_user_id, media_type, extension)
      SELECT ${id}, ${actor.id}, ${file.media}, ${asset.extension}
      WHERE (SELECT COUNT(*) FROM site_media WHERE actor_user_id=${actor.id} AND created_at > datetime('now','-1 minute')) < 10
        AND (SELECT COUNT(*) FROM site_media WHERE actor_user_id=${actor.id} AND created_at > datetime('now','-1 hour')) < 80
      RETURNING id
    `;
    if (!reserved) throw new MediaError("Upload limit reached. Wait a minute and try again.", 429);
    try {
      let images: ProductImageTransforms | undefined;
      if (file.media !== "video") {
        try { images = (getCloudflareContext().env as { IMAGES?: ProductImageTransforms }).IMAGES; } catch { /* no Worker binding */ }
      }
      if (file.media === "gif") {
        await putPublicProductFile(`cms-site-assets/${id}-still.webp`, await normalize(bytes, "image", images), "image/webp");
      }
      await putPublicProductFile(asset.key, await normalize(bytes, file.media, images), asset.mime);
      await db`UPDATE site_media SET state='ready' WHERE id=${id} AND state='reserved'`;
    } catch (error) {
      try { await db`UPDATE site_media SET state='failed' WHERE id=${id} AND state='reserved'`; } catch { /* retain upload failure */ }
      throw error;
    }
    return respond(true, "Media uploaded.", 201, { url: path, media_type: file.media });
  } catch (error) {
    if (error instanceof AccessError || error instanceof MediaError) return respond(false, error.message, error.status);
    console.error("Site media upload failed.");
    return respond(false, "Could not upload the file. Your existing media was not changed.", 503);
  }
}
