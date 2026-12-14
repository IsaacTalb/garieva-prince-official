import "server-only";
import { getDatabase } from "@/lib/db/d1/client";
import { MediaError } from "@/lib/admin/product-gallery-validation";
import { siteAssetPath, type SiteAssetType } from "@/schemas/site-media";

export async function assertSiteAssetReady(url: string, mediaType: SiteAssetType) {
  const asset = siteAssetPath(url);
  if (!asset) throw new MediaError("Upload a file from this editor instead of pasting a media URL.", 400);
  const db = getDatabase();
  const [row] = await db`SELECT media_type FROM site_media WHERE id=${asset.id} AND extension=${asset.extension} AND state='ready'`;
  if (!row || row.media_type !== mediaType) throw new MediaError("Upload a file matching the selected media type before publishing.", 400);
}
