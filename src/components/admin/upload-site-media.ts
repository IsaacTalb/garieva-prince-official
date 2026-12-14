import { siteAssetPath, type SiteAssetType } from "@/schemas/site-media";
import { getMediaType, limit } from "./catalog-create-asset-queue";

export async function uploadSiteMedia(file: File, expected?: SiteAssetType) {
  const mime = getMediaType(file);
  if (!mime || file.size < 1 || file.size > limit) throw new Error("Choose a supported file up to 5 MiB.");
  const fileType = mime === "image/gif" ? "gif" : mime.startsWith("video/") ? "video" : "image";
  if (expected && fileType !== expected) throw new Error("Choose a file that matches the selected media type.");
  const response = await fetch("/api/admin/site-media", {
    method: "POST", headers: { "Content-Type": mime }, body: file,
  });
  const result = await response.json().catch(() => null);
  const data = result?.data;
  const type: SiteAssetType = data?.media_type;
  if (!response.ok || !result?.success || typeof data?.url !== "string" || !siteAssetPath(data.url) ||
    type !== fileType) {
    throw new Error(result?.success && expected ? "Choose a file that matches the selected type." :
      result?.message ?? "The file could not be uploaded.");
  }
  return { url: data.url as string, type };
}
