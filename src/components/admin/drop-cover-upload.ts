import { campaignCoverSchema, ownedDropCoverKey } from "@/schemas/campaign-cover";
import { getMediaType, limit } from "./catalog-create-asset-queue";

export async function uploadDropCover(id: string, source: File | { draftId: string }, x = 50, y = 50) {
  const params = new URLSearchParams({ kind: "drops", id, attach: "1", x: String(x), y: String(y) });
  let init: RequestInit = { method: "POST" };
  if ("draftId" in source) {
    params.set("asset", source.draftId);
  } else {
    const mime = getMediaType(source);
    if (!mime || !source.size || source.size > limit) throw new Error("Choose a JPG, PNG, WebP, GIF, MP4 or WebM file up to 5 MiB.");
    init = { ...init, body: source, headers: { "Content-Type": mime } };
  }
  const response = await fetch(`/api/admin/campaign-cover/draft?${params}`, init);
  const result = await response.json().catch(() => null);
  const cover = campaignCoverSchema.safeParse(result?.data?.cover);
  if (!response.ok || result?.success !== true || !cover.success || !ownedDropCoverKey(cover.data.media_url, id)) {
    throw new Error(typeof result?.message === "string" ? result.message : "Could not confirm the cover was saved. Check the drop before retrying.");
  }
  return { cover: cover.data, message: String(result.message ?? "Drop cover saved.") };
}
