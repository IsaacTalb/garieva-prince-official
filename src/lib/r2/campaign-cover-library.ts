import "server-only";
import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import { getR2, getR2Configuration } from "./client";
import { campaignCoverSchema, isCampaignCoverOnPublicCdn, type CampaignCover } from "@/schemas/campaign-cover";

export type CampaignLibraryAsset = { name: string; url: string; type: CampaignCover["media_type"] };

/** Only the configured public bucket is listed. Rows are read-only and bounded. */
export async function listCampaignCoverLibrary(): Promise<CampaignLibraryAsset[]> {
  const env = getR2Configuration();
  const page = await getR2().send(new ListObjectsV2Command({ Bucket: env.R2_PUBLIC_BUCKET_NAME, MaxKeys: 150 }), {
    abortSignal: AbortSignal.timeout(3_000),
  });
  return (page.Contents ?? []).flatMap((object) => {
    const key = object.Key;
    if (!key || !object.Size || !/\.(avif|jpe?g|png|webp|gif|mp4|webm)$/i.test(key)) return [];
    const segments = key.split("/");
    if (segments.some((segment) => !segment || segment === "." || segment === ".." || segment.includes("\\"))) return [];
    const type = /\.(mp4|webm)$/i.test(key) ? "video" : /\.gif$/i.test(key) ? "gif" : "image";
    const url = `${env.R2_PUBLIC_BASE_URL.replace(/\/$/, "")}/${segments.map(encodeURIComponent).join("/")}`;
    const cover = campaignCoverSchema.safeParse({ media_type: type, media_url: url, alt_text: null, focal_x: 50, focal_y: 50 });
    if (!cover.success || !isCampaignCoverOnPublicCdn(url, env.R2_PUBLIC_BASE_URL)) return [];
    return [{ name: key, url, type }];
  });
}
