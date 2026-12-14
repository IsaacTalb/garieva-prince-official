import { normalizeProductImage, type ProductImageTransforms } from "@/lib/admin/product-image-transform";
import { MediaError } from "@/lib/admin/product-gallery-validation";
import type { SiteAssetType } from "@/schemas/site-media";

export async function normalizedSiteUpload(bytes: Uint8Array, type: SiteAssetType, images?: ProductImageTransforms) {
  if (type === "video") return bytes;
  if (!images) throw new MediaError("Photo processing is unavailable. Please try again.", 503);
  try {
    return await normalizeProductImage(images, new Blob([new Uint8Array(bytes)]).stream(), type === "gif");
  } catch {
    throw new MediaError("That image could not be processed. Choose another file or a smaller image.", 422);
  }
}
