import { HeadObjectCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import {
  deleteProductImage, getProductImages, registerPublishedProductImage, reorderProductImages,
  setPrimaryProductImage, updateProductImage,
} from "@/lib/db/d1/product_images";
import { publishProductImageDraft } from "@/lib/admin/publish-product-image";
import { getR2, getR2Configuration } from "@/lib/r2/client";
import {
  authorizeMedia, canonicalPublicUrl, isAssetMime, limitedBytes, logProductMedia,
  maxProductAssetBytes, MediaError, mediaFailure, mediaMutation, mediaResponse,
  previewPath, validateAsset,
} from "./support";

type RouteContext = { params: Promise<{ productId: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const { productId } = await params;
    await authorizeMedia(productId);
    if (new URL(request.url).searchParams.get("published") === "1") {
      const config = getR2Configuration();
      const base = config.R2_PUBLIC_BASE_URL.replace(/\/$/, "");
      const prefixes = [`product/${productId}/`, `garieva-prince/media/products/${productId}/`];
      const results = await Promise.all(prefixes.map((Prefix) => getR2().send(new ListObjectsV2Command({
        Bucket: config.R2_PUBLIC_BUCKET_NAME, Prefix, MaxKeys: 40,
      }))));
      const assets = results.flatMap(({ Contents }) => (Contents ?? []).flatMap(({ Key, Size }) => {
        if (!Key || !Size) return [];
        const extension = Key.split(".").at(-1)?.toLowerCase();
        const type = extension === "gif" ? "gif" : extension === "mp4" || extension === "webm" ? "video"
          : extension && ["avif", "jpg", "jpeg", "png", "webp"].includes(extension) ? "image" : null;
        if (!type) return [];
        try {
          const canonical = canonicalPublicUrl(`${base}/${Key}`, base, productId);
          return [{ name: Key.split("/").at(-1), url: canonical.url, type }];
        } catch { return []; }
      }));
      return mediaResponse(true, "Published product assets loaded.", { assets, truncated: results.some(({ IsTruncated }) => IsTruncated) });
    }
    return mediaResponse(true, "Gallery loaded.", await getProductImages(productId));
  } catch (error) { return mediaFailure(error); }
}

async function inspectPublicAsset(productId: string, url: string, mediaType: "image" | "video" | "gif") {
  const config = getR2Configuration();
  const asset = canonicalPublicUrl(url, config.R2_PUBLIC_BASE_URL, productId);
  try {
    const { ContentType, ContentLength } = await getR2().send(new HeadObjectCommand({
      Bucket: config.R2_PUBLIC_BUCKET_NAME, Key: asset.key,
    }));
    if (!ContentLength || !(isAssetMime(ContentType) || ContentType === "image/avif")
      || (mediaType === "video" ? !ContentType.startsWith("video/")
        : mediaType === "gif" ? ContentType !== "image/gif"
          : !ContentType.startsWith("image/") || ContentType === "image/gif")) {
      throw new MediaError("That public object does not match the selected asset type.", 400);
    }
  } catch (error) {
    if (error instanceof MediaError) throw error;
    throw new MediaError("Could not verify that public product asset.", 400);
  }
  return asset.url;
}

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const { productId } = await params;
    const { actorId, name, db } = await authorizeMedia(productId, request);
    const contentType = request.headers.get("content-type");
    if (contentType === "application/json" || contentType?.startsWith("application/json;")) {
      const bytes = await limitedBytes(request, 16_384);
      let input: unknown;
      try { input = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new MediaError("Invalid gallery request.", 400); }
      const parsed = mediaMutation.safeParse(input);
      if (!parsed.success) throw new MediaError("Review the submitted gallery fields.", 400);
      const value = parsed.data;
      if (value.action === "publish_draft") {
        const image = await publishProductImageDraft(productId, value.id, actorId, name);
        return mediaResponse(true, "Photo published. It is visible when the product is live.", image);
      }
      if (value.action === "register") {
        const url = await inspectPublicAsset(productId, value.url, value.media_type);
        const thumbnail = value.thumbnail_url ? await inspectPublicAsset(productId, value.thumbnail_url, "image") : null;
        const image = await registerPublishedProductImage({
          product_id: productId, media_type: value.media_type, url,
          alt_text: value.alt_text, thumbnail_url: thumbnail, color_variant: value.color_variant,
        });
        if (!image) throw new MediaError("Asset already attached, product unavailable, or the gallery is full.", 409);
        const logged = await logProductMedia(actorId, "created", image.id, `Attached published gallery media to ${name}`);
        return mediaResponse(true, logged ? "Published asset attached." : "Asset attached. Activity logging failed.", image, 201);
      }
      if (value.action === "metadata") {
        const thumbnail = value.thumbnail_url ? await inspectPublicAsset(productId, value.thumbnail_url, "image") : value.thumbnail_url;
        const image = await updateProductImage(productId, value.id, {
          alt_text: value.alt_text, color_variant: value.color_variant, thumbnail_url: thumbnail,
        });
        if (!image) throw new MediaError("Gallery asset not found.", 404);
        const logged = await logProductMedia(actorId, "updated", value.id, `Updated product media metadata for ${name}`);
        return mediaResponse(true, logged ? "Media details saved." : "Details saved. Activity logging failed.", image);
      }
      if (value.action === "delete") {
        if (!await deleteProductImage(productId, value.id)) throw new MediaError("Gallery asset not found.", 404);
        const logged = await logProductMedia(actorId, "deleted", value.id, `Removed gallery media from ${name}`);
        return mediaResponse(true, logged ? "Asset removed from the gallery." : "Asset removed. Activity logging failed.");
      }
      if (value.action === "primary") {
        if (!await setPrimaryProductImage(productId, value.id)) throw new MediaError("Gallery asset not found.", 404);
        const logged = await logProductMedia(actorId, "updated", value.id, `Changed the primary gallery asset for ${name}`);
        return mediaResponse(true, logged ? "Primary asset updated." : "Primary updated. Activity logging failed.", await getProductImages(productId));
      }
      if (!await reorderProductImages(productId, value.ids)) {
        throw new MediaError("The gallery changed. Refresh it and try again.", 409);
      }
      const logged = await logProductMedia(actorId, "updated", value.ids[0], `Reordered gallery assets for ${name}`);
      return mediaResponse(true, logged ? "Gallery order saved." : "Order saved. Activity logging failed.", await getProductImages(productId));
    }

    if (!isAssetMime(contentType ?? undefined)) throw new MediaError("Choose a JPEG, PNG, WebP, GIF, MP4, or WebM file.", 415);
    const bytes = await limitedBytes(request, maxProductAssetBytes);
    const asset = validateAsset(bytes, contentType);
    if (!asset) throw new MediaError("The file header does not match the selected media format.", 400);
    const id = crypto.randomUUID();
    const objectKey = `cms-product-private/${productId}/${id}.${asset.extension}`;
    const bucket = getR2Configuration().R2_PRIVATE_BUCKET_NAME;
    const client = getR2();

    // Reserve before R2 writes. A distinct prefix keeps these files outside the existing publication contract.
    const [reserved] = await db.batch([{
      query: `INSERT INTO product_media_staging (id,product_id,actor_user_id,object_key,content_type,byte_length,state)
        SELECT ?,?,?,?,?,?,'reserved' WHERE EXISTS (SELECT 1 FROM products WHERE id=?)
        AND (SELECT COUNT(*) FROM product_images WHERE product_id=?) < 100
        AND (SELECT COUNT(*) FROM product_media_staging WHERE product_id=? AND object_key LIKE 'cms-product-private/%'
          AND (state='reserved' OR (state='ready' AND EXISTS (SELECT 1 FROM product_images WHERE id=product_media_staging.id AND product_id=product_media_staging.product_id)))) < 20
        AND (SELECT COUNT(*) FROM product_media_staging WHERE actor_user_id=? AND datetime(created_at)>datetime('now','-1 minute')) < 20`,
      params: [id, productId, actorId, objectKey, asset.mime, bytes.byteLength, productId, productId, productId, actorId],
    }]);
    if (reserved !== 1) throw new MediaError("Gallery or upload limit reached, or the product is unavailable.", 409);

    try {
      await client.send(new PutObjectCommand({
        Bucket: bucket, Key: objectKey, ContentType: asset.mime, Body: bytes,
        CacheControl: "private, no-store", ContentLength: bytes.byteLength,
      }));
      await db.batch([
        { query: `INSERT INTO product_images (id,product_id,media_type,url,sort_order)
          VALUES (?,?,?,?,(SELECT COALESCE(MAX(sort_order),-1) + 1 FROM product_images WHERE product_id=?))`,
          params: [id, productId, asset.media, previewPath(productId, id), productId] },
        { query: "UPDATE product_media_staging SET state='ready' WHERE id=? AND product_id=? AND state='reserved'",
          params: [id, productId] },
      ]);
    } catch {
      await Promise.resolve().then(() => db`UPDATE product_media_staging SET state='failed' WHERE id=${id} AND state='reserved'`).catch(() => undefined);
      throw new MediaError("Upload could not be finalized. The private staging entry was retained for review.", 503);
    }
    const logged = await logProductMedia(actorId, "created", id, `Uploaded private gallery media for ${name}`);
    const response = mediaResponse(true, logged ? "Private preview uploaded. It is not published." : "Private preview uploaded. Activity logging failed.", await getProductImages(productId), 201);
    response.headers.set("X-Product-Image-Id", id);
    return response;
  } catch (error) { return mediaFailure(error); }
}
