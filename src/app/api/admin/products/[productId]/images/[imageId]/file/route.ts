import { GetObjectCommand } from "@aws-sdk/client-s3";
import { z } from "zod";
import { getR2, getR2Configuration } from "@/lib/r2/client";
import { authorizeMedia, isAssetMime, MediaError, mediaFailure, previewPath } from "../../support";

type Context = { params: Promise<{ productId: string; imageId: string }> };

export async function GET(request: Request, { params }: Context) {
  try {
    const { productId, imageId } = await params;
    const { db } = await authorizeMedia(productId);
    if (!z.uuid().safeParse(imageId).success) throw new MediaError("Invalid gallery asset.", 400);
    const [record] = await db`
      SELECT stage.object_key, stage.content_type FROM product_media_staging stage
      JOIN product_images image ON image.id = stage.id AND image.product_id = stage.product_id
      WHERE stage.product_id = ${productId} AND stage.id = ${imageId} AND stage.state = 'ready'
        AND image.url = ${previewPath(productId, imageId)}
    `;
    if (!record || !String(record.object_key).startsWith(`cms-product-private/${productId}/${imageId}.`)
      || !isAssetMime(record.content_type)) throw new MediaError("Private preview not found.", 404);
    const requestedRange = request.headers.get("range");
    const range = requestedRange && /^bytes=(?:\d{1,10}-\d{0,10}|-\d{1,10})$/.test(requestedRange) ? requestedRange : undefined;
    let object;
    try {
      object = await getR2().send(new GetObjectCommand({
        Bucket: getR2Configuration().R2_PRIVATE_BUCKET_NAME, Key: record.object_key, Range: range,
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
