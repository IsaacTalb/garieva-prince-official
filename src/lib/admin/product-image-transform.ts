import { canonicalPublicUrl, limitedBytes, maxProductAssetBytes, MediaError, validateAsset } from "./product-gallery-validation";

export type ProductImageTransforms = {
  input(body: ReadableStream<Uint8Array>): {
    transform(options: { width: number; height: number; fit: "scale-down" }): {
      output(options: { format: "image/webp"; anim: boolean; quality: number }): Promise<{ response(): Response }>;
    };
  };
};

const publishableFormats = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
} as const;

export function publicationPlan(productId: string, imageId: string, mime: unknown, publicBase: string) {
  if (typeof mime !== "string" || !Object.hasOwn(publishableFormats, mime)) {
    throw new MediaError("This file remains private. To publish a video, attach a prepared video from the public media library.", 415);
  }
  const extension = publishableFormats[mime as keyof typeof publishableFormats];
  const key = `product/${productId}/cms-${imageId}.webp`;
  const asset = canonicalPublicUrl(`${publicBase.replace(/\/$/, "")}/${key}`, publicBase, productId);
  const animated = mime === "image/gif";
  const posterKey = `product/${productId}/cms-${imageId}-poster.webp`;
  return {
    ...asset,
    originalKey: `cms-product-private/${productId}/${imageId}.${extension}`,
    animated,
    poster: animated ? canonicalPublicUrl(`${publicBase.replace(/\/$/, "")}/${posterKey}`, publicBase, productId) : null,
  };
}

export async function normalizeProductImage(binding: ProductImageTransforms, source: ReadableStream<Uint8Array>, animated: boolean) {
  const response = (await binding.input(source).transform({ width: 2200, height: 2200, fit: "scale-down" })
    .output({ format: "image/webp", quality: 86, anim: animated })).response();
  if (!response.ok || response.headers.get("content-type") !== "image/webp") throw new Error("Invalid image transform");
  const output = await limitedBytes(response, maxProductAssetBytes);
  if (!validateAsset(output, "image/webp")) throw new Error("Invalid normalized image");
  return output;
}

/** A successful R2 PUT does not prove that the configured web origin serves the file to shoppers. */
export async function confirmPublicPhoto(url: string, request: typeof fetch = fetch) {
  try {
    const response = await request(url, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(6500) });
    if (!response.ok || response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "image/webp") {
      throw new Error("Public image unavailable");
    }
  } catch {
    throw new MediaError("The storefront media URL isn’t serving the processed image. Check the public R2 domain, then retry here. Your upload is still saved as a draft.", 503);
  }
}
