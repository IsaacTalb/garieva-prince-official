import { z } from "zod";

export const campaignKindSchema = z.enum(["collections", "drops"]);
export type CampaignKind = z.infer<typeof campaignKindSchema>;
const dropCoverPath = /^\/media\/drop-covers\/([A-Za-z0-9_-]{1,100})\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:webp|mp4|webm))$/;
export function ownedDropCoverKey(path: string, dropId: string): string | null {
  const match = dropCoverPath.exec(path);
  return match?.[1] === dropId ? `campaign/drops/${dropId}/${match[2]}` : null;
}
export const campaignCoverSchema = z.strictObject({
  media_type: z.enum(["image", "video", "gif"]),
  media_url: z.string().max(2048).refine((raw) => {
    if (dropCoverPath.test(raw)) return true;
    if (!/^https:\/\//i.test(raw) || !URL.canParse(raw)) return false;
    const url = new URL(raw);
    return !url.username && !url.password && !url.search && !url.hash && !raw.includes("\\");
  }, "Use an unsigned, public HTTPS asset URL."),
  alt_text: z.string().trim().max(240).nullable(),
  focal_x: z.int().min(0).max(100),
  focal_y: z.int().min(0).max(100),
});
export type CampaignCover = z.infer<typeof campaignCoverSchema>;

export function isCampaignCoverOnPublicCdn(asset: string, base: string | undefined) {
  if (!base || !URL.canParse(base) || !URL.canParse(asset)) return false;
  const expected = new URL(base);
  const actual = new URL(asset);
  const prefix = expected.pathname.replace(/\/$/, "") + "/";
  return expected.protocol === "https:" && !expected.username && !expected.password && !expected.search && !expected.hash
    && !actual.username && !actual.password && !actual.search && !actual.hash && !asset.includes("\\")
    && actual.origin === expected.origin
    && actual.pathname.startsWith(prefix) && actual.pathname.length > prefix.length
    && !/%2f|%5c/i.test(actual.pathname);
}

export function isValidCampaignMedia(asset: string, kind: CampaignKind, id: string, base?: string) {
  return (kind === "drops" && Boolean(ownedDropCoverKey(asset, id))) || isCampaignCoverOnPublicCdn(asset, base);
}
