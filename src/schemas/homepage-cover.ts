import { z } from "zod";
import { siteAssetPath } from "@/schemas/site-media";

function mediaUrl(extension: RegExp) {
  return z.union([z.string().refine((value) => Boolean(siteAssetPath(value)) && extension.test(value)), z.url({ protocol: /^https$/, hostname: z.regexes.domain })
    .max(2048)
    .refine((value) => {
      if (!URL.canParse(value)) return false;
      const url = new URL(value);
      return !url.username && !url.password && extension.test(url.pathname);
    }, "Use a public HTTPS URL with a supported file extension.")]);
}

export const comingSoonSettingsSchema = z.strictObject({
  mode: z.literal("countdown"),
  launchAt: z.iso.datetime(),
  heading: z.string().trim().min(1).max(100).optional(),
  mediaUrl: z.string().refine((url) => Boolean(siteAssetPath(url)), "Select a valid uploaded cover.").optional(),
  mediaType: z.enum(["image", "gif", "video"]).optional(),
});
export const comingSoonCommandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("save_draft"), settings: comingSoonSettingsSchema }),
  z.strictObject({ action: z.literal("publish"), settings: comingSoonSettingsSchema }),
  z.strictObject({ action: z.literal("unpublish") }),
  z.strictObject({ action: z.literal("delete") }),
]);
export type ComingSoonSettings = z.infer<typeof comingSoonSettingsSchema>;

export const homepageCoverSchema = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("live") }),
  comingSoonSettingsSchema,
  z.strictObject({
    mode: z.literal("media"),
    mediaType: z.enum(["image", "gif", "video"]).optional(),
    mediaUrl: mediaUrl(/\.(mp4|mov|webm|gif|jpe?g|png|webp|avif)$/i),
    posterUrl: mediaUrl(/\.(jpg|jpeg|png|webp|avif)$/i).optional(),
  }),
]);

export type HomepageCoverSettings = z.infer<typeof homepageCoverSchema>;
export const defaultHomepageCover: HomepageCoverSettings = { mode: "live" };
