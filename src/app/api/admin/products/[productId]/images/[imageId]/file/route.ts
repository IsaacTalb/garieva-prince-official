import { GetObjectCommand } from "@aws-sdk/client-s3";
import { z } from "zod";
import { getPublicProductFile, headPublicProductFile } from "@/lib/r2/product-media-bucket";
import { publishedProductKey, resolveMediaRange } from "@/lib/r2/public-product-assets";
import { getR2, getPrivateR2BucketName } from "@/lib/r2/client";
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
    const range = requestedRange && /^bytes=(?:\d{1,10}-\d{0,10}|-\d{1,10})$/.test(requestedRange) ? requestedRange : undefined;
    let object;
    try {
      object = await getR2().send(new GetObjectCommand({
        Bucket: getPrivateR2BucketName(), Key: record.object_key, Range: range,
      }));
    } catch (error) {
      if (error instanceof Error && error.name === "InvalidRange") throw new MediaError("Media range unavailable.", 416);
      throw new MediaError("Media preview is not available.", 404);
    }
    if (!object.Body) throw new MediaError("Media preview is not available.", 404);
    const headers = new Headers({
      "Content-Type": record.content_type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Accept-Ranges": "bytes",
    });
    if (object.ContentRange) headers.set("Content-Range", object.ContentRange);
    if (object.ContentLength !== undefined) headers.set("Content-Length", String(object.ContentLength));
    return new Response(object.Body.transformToWebStream(), { headers, status: object.ContentRange ? 206 : 200 });
  } catch (error) { return mediaFailure(error); }
}
