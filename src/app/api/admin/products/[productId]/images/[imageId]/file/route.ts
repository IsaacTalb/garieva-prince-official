import { z } from "zod";
import { getPublicProductFile, headPublicProductFile } from "@/lib/r2/product-media-bucket";
import { publishedProductKey, resolveMediaRange } from "@/lib/r2/public-product-assets";
import { privateObjectBucket } from "@/lib/r2/private-object-bucket";
import { privateGalleryObjectKey } from "@/lib/admin/product-gallery-validation";
import { authorizeMedia, isAssetMime, MediaError, mediaFailure, previewPath } from "../../support";

type Context = { params: Promise<{ productId: string; imageId: string }> };

export async function GET(request: Request, { params }: Context) {
  try {
    const { productId, imageId } = await params;
    const { db } = await authorizeMedia(productId);
    if (!z.uuid().safeParse(imageId).success) throw new MediaError("Invalid gallery asset.", 400);
    const [image] = await db`SELECT url, thumbnail_url FROM product_images WHERE id=${imageId} AND product_id=${productId}`;
    const poster = new URL(request.url).searchParams.get("poster") === "1";
    const asset = poster ? image?.thumbnail_url : image?.url;
    const published = typeof asset === "string" ? publishedProductKey(asset, process.env.R2_PUBLIC_BASE_URL, productId) : null;
    if (published) {
      const rangeHeader = request.headers.get("range");
      const head = rangeHeader ? await headPublicProductFile(published) : null;
      if (rangeHeader && !head?.size) throw new MediaError("Media preview is not available.", 404);
      const range = rangeHeader && head?.size ? resolveMediaRange(rangeHeader, head.size) : null;
      if (rangeHeader && !range) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${head?.size}` } });
      const file = await getPublicProductFile(published, range ?? undefined);
      if (!file?.body || !file.length || !(isAssetMime(file.mime) || file.mime === "image/avif")) {
        throw new MediaError("Media preview is not available.", 404);
      }
      const headers = new Headers({
        "Content-Type": file.mime, "Content-Length": String(file.length), "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      });
      if (range) headers.set("Content-Range", `bytes ${range.offset}-${range.offset + range.length - 1}/${head?.size}`);
      return new Response(file.body, { headers, status: range ? 206 : 200 });
    }
    if (poster) throw new MediaError("Media poster is not available.", 404);
    const [record] = await db`
      SELECT stage.object_key, stage.content_type FROM product_media_staging stage
      JOIN product_images image ON image.id = stage.id AND image.product_id = stage.product_id
      WHERE stage.product_id = ${productId} AND stage.id = ${imageId} AND stage.state = 'ready'
        AND image.url = ${previewPath(productId, imageId)}
    `;
    if (!record || !privateGalleryObjectKey(productId, imageId, record.content_type, String(record.object_key))) throw new MediaError("Private preview not found.", 404);
    const requestedRange = request.headers.get("range");
    let total: number | undefined;
    let range: ReturnType<typeof resolveMediaRange> = null;
    let object;
    try {
      const storage = privateObjectBucket();
      const key = String(record.object_key);
      if (requestedRange) {
        total = (await storage.head(key))?.length;
        if (!total) throw new MediaError("Media preview is not available.", 404);
        range = resolveMediaRange(requestedRange, total);
        if (!range) return new Response(null, { status: 416, headers: {
          "Cache-Control": "private, no-store", "Content-Range": `bytes */${total}`,
        } });
      }
      object = await storage.get(key, range ?? undefined);
      if (!object?.length || object.mime !== record.content_type) {
        await object?.body?.cancel();
        throw new MediaError("Media preview is not available.", 404);
      }
    } catch {
      throw new MediaError("Media preview is not available.", 404);
    }
    const headers = new Headers({
      "Content-Type": record.content_type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Accept-Ranges": "bytes",
    });
    if (range) headers.set("Content-Range", `bytes ${range.offset}-${range.offset + range.length - 1}/${total}`);
    headers.set("Content-Length", String(object.length));
    return new Response(object.body, { headers, status: range ? 206 : 200 });
  } catch (error) { return mediaFailure(error); }
}
