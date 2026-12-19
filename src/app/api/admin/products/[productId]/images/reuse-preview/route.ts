import { getPublicProductFile, headPublicProductFile } from "@/lib/r2/product-media-bucket";
import { isProductAssetKey, isProductImageKey, resolveMediaRange } from "@/lib/r2/public-product-assets";
import { authorizeMedia, isAssetMime, mediaFailure, MediaError } from "../support";

export async function GET(request: Request, { params }: { params: Promise<{ productId: string }> }) {
  try {
    const { productId } = await params;
    await authorizeMedia(productId);
    const key = new URL(request.url).searchParams.get("key");
    if (!key || !isProductAssetKey(key, productId)) throw new MediaError("Media preview is not available.", 404);
    const rangeHeader = request.headers.get("range");
    const head = rangeHeader ? await headPublicProductFile(key) : null;
    if (rangeHeader && !head?.size) throw new MediaError("Media preview is not available.", 404);
    const range = rangeHeader && head?.size ? resolveMediaRange(rangeHeader, head.size) : null;
    const headers = new Headers({
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox", "Cross-Origin-Resource-Policy": "same-origin",
    });
    if (rangeHeader && !range) {
      headers.set("Content-Range", `bytes */${head?.size}`);
      return new Response(null, { status: 416, headers });
    }
    const file = await getPublicProductFile(key, range ?? undefined);
    if (!file?.body || !file.length || !(isAssetMime(file.mime) || file.mime === "image/avif") ||
      (isProductImageKey(key) ? !file.mime.startsWith("image/") : !file.mime.startsWith("video/"))) {
      await file?.body?.cancel();
      throw new MediaError("Media preview is not available.", 404);
    }
    headers.set("Content-Type", file.mime);
    headers.set("Content-Length", String(file.length));
    headers.set("Accept-Ranges", "bytes");
    if (range) headers.set("Content-Range", `bytes ${range.offset}-${range.offset + range.length - 1}/${head?.size}`);
    return new Response(file.body, { status: range ? 206 : 200, headers });
  } catch (error) { return mediaFailure(error); }
}
