import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { productImagePath } from "@/lib/r2/public-product-assets";
import { putPublicProductFile } from "@/lib/r2/product-media-bucket";
import { MediaError, validateAsset } from "./product-gallery-validation";
import { normalizeProductImage, type ProductImageTransforms } from "./product-image-transform";

export async function prepareProductMedia(productId: string, id: string, bytes: Uint8Array, mime: string) {
  const source = validateAsset(bytes, mime);
  if (!source) throw new MediaError("The file does not match the selected media format.", 400);
  const key = `product/${productId}/cms-${id}.${source.media === "video" ? source.extension : "webp"}`;
  let files = [{ key, bytes, mime }];
  let thumbnail_url: string | null = null;
  if (source.media !== "video") {
    let binding: ProductImageTransforms | undefined;
    try { binding = (getCloudflareContext().env as { IMAGES?: ProductImageTransforms }).IMAGES; }
    catch { /* A local Next server does not always have Worker bindings. */ }
    if (!binding) throw new MediaError("Photo processing is unavailable. No media was attached.", 503);
    const stream = () => new Blob([new Uint8Array(bytes)]).stream();
    try {
      const isGif = source.media === "gif";
      const [image, poster] = await Promise.all([
        normalizeProductImage(binding, stream(), isGif),
        isGif ? normalizeProductImage(binding, stream(), false) : null,
      ]);
      files = [{ key, bytes: image, mime: "image/webp" }];
      if (poster) {
        const posterKey = `product/${productId}/cms-${id}-poster.webp`;
        files.push({ key: posterKey, bytes: poster, mime: "image/webp" });
        thumbnail_url = productImagePath(productId, posterKey);
      }
    } catch { throw new MediaError("Could not process this photo. Try a smaller JPEG, PNG, WebP, or GIF.", 422); }
  }
  try { await Promise.all(files.map((file) => putPublicProductFile(file.key, file.bytes, file.mime))); }
  catch { throw new MediaError("Could not write or verify the file in the storefront media bucket. No media was attached.", 503); }
  return { media_type: source.media, url: productImagePath(productId, key), thumbnail_url };
}
