import { z } from "zod";

export const campaignKindSchema = z.enum(["collections", "drops"]);
export type CampaignKind = z.infer<typeof campaignKindSchema>;
export const campaignCoverSchema = z.strictObject({
  media_type: z.enum(["image", "video", "gif"]),
  media_url: z.url({ protocol: /^https$/ }).max(2048).refine((raw) => {
    if (!URL.canParse(raw)) return false;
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
