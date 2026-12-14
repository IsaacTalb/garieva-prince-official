import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getDatabase } from "@/lib/db/d1/client";
import { getProductImages } from "@/lib/db/d1/product_images";
import { getMediaByProduct } from "@/lib/db/d1/product_media";
import { getR2, getR2Configuration } from "@/lib/r2/client";
import { isProductAssetKey, isProductImageKey, registeredProductImage } from "@/lib/r2/public-product-assets";

const supported = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"]);
const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_request: Request, context: { params: Promise<{ productId: string; asset: string[] }> }) {
  const { productId, asset } = await context.params;
  const key = asset.join("/");
  if (!isProductAssetKey(key, productId) || !isProductImageKey(key)) return missing();
  try {
    const [active] = await getDatabase()`SELECT 1 FROM products WHERE id=${productId} AND is_active=1`;
    if (!active) return missing();
    const config = getR2Configuration();
    const [rows, legacy] = await Promise.all([getProductImages(productId), getMediaByProduct(productId)]);
    if (!registeredProductImage(productId, key, config.R2_PUBLIC_BASE_URL, rows, legacy)) return missing();
    const file = await getR2().send(new GetObjectCommand({ Bucket: config.R2_PUBLIC_BUCKET_NAME, Key: key }));
    if (!file.Body || !file.ContentLength || !file.ContentType || !supported.has(file.ContentType)) return missing();
    return new Response(file.Body.transformToWebStream(), { headers: {
      "Content-Type": file.ContentType,
      "Content-Length": String(file.ContentLength),
      "Cache-Control": "public, max-age=60, s-maxage=60",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    if (error instanceof Error && (error.name === "NoSuchKey" || error.name === "NotFound")) return missing();
    console.error("Published product image delivery failed.");
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
