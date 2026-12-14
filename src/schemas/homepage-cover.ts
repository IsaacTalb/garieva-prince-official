import { z } from "zod";

function mediaUrl(extension: RegExp) {
  return z.url({ protocol: /^https$/, hostname: z.regexes.domain })
    .max(2048)
    .refine((value) => {
      if (!URL.canParse(value)) return false;
      const url = new URL(value);
      return !url.username && !url.password && extension.test(url.pathname);
    }, "Use a public HTTPS URL with a supported file extension.");
}

export const homepageCoverSchema = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("live") }),
  z.strictObject({ mode: z.literal("countdown"), launchAt: z.iso.datetime() }),
  z.strictObject({
    mode: z.literal("media"),
    mediaUrl: mediaUrl(/\.(mp4|mov|webm|gif|jpe?g|png|webp|avif)$/i),
    posterUrl: mediaUrl(/\.(jpg|jpeg|png|webp|avif)$/i).optional(),
  }),
]);

export type HomepageCoverSettings = z.infer<typeof homepageCoverSchema>;
export const defaultHomepageCover: HomepageCoverSettings = { mode: "live" };
