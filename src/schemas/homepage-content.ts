import { z } from "zod";

export const homepageContentSectionSchema = z.enum(["hero", "announcement_bar", "promo_banner"]);
export const homepageContentMediaTypeSchema = z.enum(["image", "video", "gif"]);
export const homepageContentThemeSchema = z.enum(["light", "dark"]);
export const homepageContentAlignmentSchema = z.enum(["left", "center", "right"]);
const color = z.string().regex(/^#[0-9a-f]{6}$/i, "Choose a six-digit hex color.").nullish();

const safeUrl = z.string().trim().min(1).max(2048).refine((value) => {
  if ([...value].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127 || character === "\\")) {
    return false;
  }
  if (value.startsWith("/")) return !value.startsWith("//");
  if (!/^https:\/\//i.test(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password;
}, "Use a site-relative path or an HTTPS URL without credentials.");

const fields = {
  section: homepageContentSectionSchema,
  headline: z.string().trim().min(1).max(200).nullish(),
  subheadline: z.string().trim().min(1).max(500).nullish(),
  media_type: homepageContentMediaTypeSchema.nullish(),
  media_url: safeUrl.nullish(),
  cta_label: z.string().trim().min(1).max(100).nullish(),
  cta_href: safeUrl.nullish(),
  theme: homepageContentThemeSchema,
  text_alignment: homepageContentAlignmentSchema,
  background_color: color,
  text_color: color,
  starts_at: z.iso.datetime({ offset: true }).nullish(),
  ends_at: z.iso.datetime({ offset: true }).nullish(),
  is_active: z.boolean(),
  sort_order: z.int(),
};

function isChronological(input: { starts_at?: string | null; ends_at?: string | null }) {
  return !input.starts_at || !input.ends_at || Date.parse(input.starts_at) <= Date.parse(input.ends_at);
}

export const createHomepageContentSchema = z.strictObject({
  ...fields,
  theme: fields.theme.default("dark"),
  text_alignment: fields.text_alignment.default("left"),
  is_active: fields.is_active.default(true),
  sort_order: fields.sort_order.default(0),
}).refine(isChronological, { path: ["ends_at"], message: "End time cannot precede start time." });

export const updateHomepageContentSchema = z.strictObject(fields).partial()
  .refine(isChronological, { path: ["ends_at"], message: "End time cannot precede start time." });

export type HomepageContentSection = z.infer<typeof homepageContentSectionSchema>;
export type HomepageContentMediaType = z.infer<typeof homepageContentMediaTypeSchema>;
export type HomepageContentTheme = z.infer<typeof homepageContentThemeSchema>;
export type CreateHomepageContentInput = z.input<typeof createHomepageContentSchema>;
export type UpdateHomepageContentInput = z.input<typeof updateHomepageContentSchema>;

export const homepageContentReorderSchema = z.strictObject({
  section: homepageContentSectionSchema,
  ids: z.array(z.string().min(1).max(128)).min(1).max(1000),
}).refine(({ ids }) => new Set(ids).size === ids.length, {
  path: ["ids"],
  message: "Each content block must appear once.",
});
