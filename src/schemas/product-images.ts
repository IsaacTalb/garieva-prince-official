import { z } from "zod";
import { garmentViews } from "@/lib/garment-view";

export const garmentViewSchema = z.enum(garmentViews);

export const productImageMediaTypeSchema = z.enum(["image", "video", "gif"]);

export const productImageUrlSchema = z.string().trim().min(1).max(2048).refine((value) => {
  if (/[\\\u0000-\u001f\u007f]/u.test(value)) return false;
  if (value.startsWith("/")) return !value.startsWith("//");
  if (!/^https:\/\//i.test(value)) return false;
  try {
    const parsed = new URL(value);
    return Boolean(parsed.hostname) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}, "Use an HTTPS URL or a site-relative path");

const productImageFields = {
  media_type: productImageMediaTypeSchema,
  garment_view: garmentViewSchema.optional(),
  url: productImageUrlSchema,
  thumbnail_url: productImageUrlSchema.nullable(),
  alt_text: z.string().max(500).nullable(),
  color_variant: z.string().trim().min(1).max(100).nullable(),
  sort_order: z.number().int(),
  is_primary: z.boolean(),
};

export const productImageInputSchema = z.strictObject({
  ...productImageFields,
  product_id: z.string().trim().min(1).max(128),
  thumbnail_url: productImageFields.thumbnail_url.optional(),
  alt_text: productImageFields.alt_text.optional(),
  color_variant: productImageFields.color_variant.optional(),
  sort_order: productImageFields.sort_order.default(0),
  is_primary: productImageFields.is_primary.default(false),
}).refine((value) => !value.garment_view || value.media_type === "image", {
  message: "Only still photos can have a garment view",
});

export const productImageUpdateSchema = z.strictObject(productImageFields).partial()
  .refine((input) => Object.values(input).some((value) => value !== undefined), {
    message: "Provide at least one media field to update",
  });

export type ProductImageMediaType = z.infer<typeof productImageMediaTypeSchema>;
export type ProductImageInput = z.input<typeof productImageInputSchema>;
export type ProductImageUpdate = z.infer<typeof productImageUpdateSchema>;
