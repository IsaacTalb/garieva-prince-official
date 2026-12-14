import { getDatabase } from "@/lib/db/d1/client";
import { getProductImages } from "@/lib/db/d1/product_images";
import { getMediaByProduct } from "@/lib/db/d1/product_media";
import { getPublicProductFile, headPublicProductFile } from "@/lib/r2/product-media-bucket";
import { isProductAssetKey, isProductImageKey, registeredProductAsset, resolveMediaRange } from "@/lib/r2/public-product-assets";

const images = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"]);
const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
type Context = { params: Promise<{ productId: string; asset: string[] }> };

async function serve(request: Request, { params }: Context) {
  const { productId, asset } = await params;
  const key = asset.join("/");
  if (!isProductAssetKey(key, productId)) return missing();
  try {
    const [active] = await getDatabase()`SELECT 1 FROM products WHERE id=${productId} AND is_active=1`;
    if (!active) return missing();
    const [rows, legacy] = await Promise.all([getProductImages(productId), getMediaByProduct(productId)]);
    if (!registeredProductAsset(productId, key, process.env.R2_PUBLIC_BASE_URL, rows, legacy)) return missing();
    const rangeHeader = request.headers.get("Range");
    const head = rangeHeader || request.method === "HEAD" ? await headPublicProductFile(key) : null;
    if ((rangeHeader || request.method === "HEAD") && !head?.size) return missing();
    const range = rangeHeader && head?.size ? resolveMediaRange(rangeHeader, head.size) : null;
    if (rangeHeader && !range) return new Response(null, { status: 416, headers: {
      "Content-Range": `bytes */${head?.size}`, "Cache-Control": "no-store",
    } });
    const file = request.method === "HEAD" ? { mime: head?.mime, length: range?.length ?? head?.size, body: null }
      : await getPublicProductFile(key, range ?? undefined);
    if (!file?.length || !file.mime || (isProductImageKey(key) ? !images.has(file.mime)
      : file.mime !== (key.toLowerCase().endsWith(".mp4") ? "video/mp4" : "video/webm"))) return missing();
    const headers = new Headers({
      "Content-Type": file.mime, "Content-Length": String(file.length), "Accept-Ranges": "bytes",
      "Cache-Control": range ? "private, no-store" : "public, max-age=60, s-maxage=60",
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox",
    });
    if (range) headers.set("Content-Range", `bytes ${range.offset}-${range.offset + range.length - 1}/${head?.size}`);
    return new Response(file.body, { headers, status: range ? 206 : 200 });
  } catch {
    console.error("Published product media delivery failed.");
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

export const GET = serve;
export const HEAD = serve;
