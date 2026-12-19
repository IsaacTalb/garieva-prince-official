import {
  deleteProductImage, getProductImageById, getProductImages, registerPublishedProductImage, reorderProductImages,
  setPrimaryProductImage, updateProductImage,
} from "@/lib/db/d1/product_images";
import { ConfigurationError } from "@/lib/config";
import { listRestorableProductDrafts } from "@/lib/admin/product-gallery-queries";
import { resolveGalleryColor } from "@/lib/admin/product-gallery-validation";
import { prepareProductMedia } from "@/lib/admin/prepare-product-media";
import { headPublicProductFile, listPublicProductFiles } from "@/lib/r2/product-media-bucket";
import { isProductAssetKey, productImagePath, publishedProductKey } from "@/lib/r2/public-product-assets";
import { publishProductImageDraft } from "@/lib/admin/publish-product-image";
import { privateObjectBucket } from "@/lib/r2/private-object-bucket";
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
    const query = new URL(request.url).searchParams;
    if (query.get("published") === "1") {
      const prefixes = [`product/${productId}/`, `garieva-prince/media/products/${productId}/`];
      let results, rows;
      try { [results, rows] = await Promise.all([Promise.all(prefixes.map(listPublicProductFiles)), getProductImages(productId)]); }
      catch { throw new MediaError("Could not read the storefront media bucket. New uploads do not need this list.", 503); }
      const attached = new Map(rows.flatMap(row => {
        const key = publishedProductKey(row.url, process.env.R2_PUBLIC_BASE_URL, productId);
        return key ? [[key, row.media_type] as const] : [];
      }));
      const assets = results.flatMap(({ files }) => files.flatMap(({ key, size }) => {
        if (!key || !size || !isProductAssetKey(key, productId)) return [];
        const extension = key.split(".").at(-1)?.toLowerCase();
        const type = attached.get(key) ?? (extension === "gif" ? "gif" : extension === "mp4" || extension === "webm" ? "video"
          : extension && ["avif", "jpg", "jpeg", "png", "webp", "img"].includes(extension) ? "image" : null);
        return type ? [{ name: key.split("/").at(-1), url: productImagePath(productId, key),
          preview: `/api/admin/products/${encodeURIComponent(productId)}/images/reuse-preview?key=${encodeURIComponent(key)}`,
          attached: attached.has(key), type }] : [];
      }));
      return mediaResponse(true, "Existing storefront files loaded.", { assets, truncated: results.some(result => result.truncated) });
    }
    return mediaResponse(true, "Gallery loaded.", await getProductImages(productId));
  } catch (error) { return mediaFailure(error); }
}

async function inspectPublicAsset(productId: string, url: string, mediaType: "image" | "video" | "gif") {
  const base = process.env.R2_PUBLIC_BASE_URL;
  const key = publishedProductKey(url, base, productId) ??
    (base ? canonicalPublicUrl(url, base, productId).key : null);
  if (!key || !isProductAssetKey(key, productId)) throw new MediaError("Choose a storefront file for this product.", 400);
  try {
    const file = await headPublicProductFile(key);
    const mime = file?.mime;
    if (!file?.size || !(isAssetMime(mime) || mime === "image/avif")
      || (mediaType === "video" ? !mime.startsWith("video/")
        : mediaType === "gif" ? !mime.startsWith("image/")
          : !mime.startsWith("image/") || mime === "image/gif")) {
      throw new MediaError("That file does not match the selected media type.", 400);
    }
  } catch (error) {
    if (error instanceof MediaError) throw error;
    throw new MediaError("Could not verify that public product asset.", 400);
  }
  return productImagePath(productId, key);
}

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const { productId } = await params;
    const { actorId, name, db, isActive } = await authorizeMedia(productId, request);
    async function validateColor(value: string | null | undefined, publicOnly: boolean) {
      const options = await db`SELECT DISTINCT color_name FROM product_variants
        WHERE product_id = ${productId} AND (${!publicOnly ? 1 : 0}=1 OR is_active=1) AND color_name IS NOT NULL ORDER BY color_name`;
      return resolveGalleryColor(options.map(({ color_name }) => String(color_name)), value);
    }
    const contentType = request.headers.get("content-type");
    if (contentType === "application/json" || contentType?.startsWith("application/json;")) {
      const bytes = await limitedBytes(request, 16_384);
      let input: unknown;
      try { input = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new MediaError("Invalid gallery request.", 400); }
      const parsed = mediaMutation.safeParse(input);
      if (!parsed.success) throw new MediaError("Review the submitted gallery fields.", 400);
      const value = parsed.data;
      if (value.action === "restore_draft") {
        const candidate = (await listRestorableProductDrafts(db, productId)).find(({ id }) => id === value.id);
        if (!candidate) throw new MediaError("No saved draft found for this product, or it is already in the gallery.", 404);
        const color = await validateColor(value.color_variant, false);
        const key = `product-staging/${productId}/${value.id}`;
        try {
          const object = await privateObjectBucket().head(key);
          if (!object || object.mime !== candidate.content_type || !object.length || object.length !== Number(candidate.byte_length) || object.length > maxProductAssetBytes) throw new Error();
        } catch { throw new MediaError("The saved draft could not be read from private storage. Nothing was changed.", 503); }
        const [attached] = await db.batch([
          { query: `INSERT INTO product_images (id,product_id,media_type,url,color_variant,sort_order)
            SELECT id,product_id,'image',?,?,(SELECT COALESCE(MAX(sort_order),-1)+1 FROM product_images WHERE product_id=?)
            FROM product_media_staging WHERE id=? AND product_id=? AND state='ready' AND object_key=?
              AND (SELECT COUNT(*) FROM product_images WHERE product_id=?) < 100
              AND NOT EXISTS (SELECT 1 FROM admin_activity_log WHERE entity_type='product_image' AND entity_id=? AND action='deleted')
            ON CONFLICT(id) DO NOTHING`,
            params: [previewPath(productId, value.id), color, productId, value.id, productId, key, productId, value.id] },
          { query: `INSERT INTO admin_activity_log (id,admin_user_id,action,entity_type,entity_id,summary)
            SELECT ?,?,'created','product_image',?,? WHERE changes()=1`,
            params: [crypto.randomUUID(), actorId, value.id, `Restored a private upload for ${name}`.slice(0, 500)] },
        ]);
        if (attached !== 1) throw new MediaError("Gallery is full or the draft is already attached. Refresh and try again.", 409);
        return mediaResponse(true, "Saved upload restored as a private draft.", await getProductImages(productId));
      }
      if (value.action === "publish_draft") {
        if (!isActive) throw new MediaError("Make this product visible before publishing drafts.", 409);
        const draft = await getProductImageById(productId, value.id);
        if (!draft) throw new MediaError("Gallery asset not found.", 404);
        await validateColor(draft.color_variant, true);
        const image = await publishProductImageDraft(productId, value.id, actorId, name);
        return mediaResponse(true, "Media published. It is visible when the product is live.", image);
      }
      if (value.action === "register") {
        if (value.garment_view && value.media_type !== "image") throw new MediaError("Choose a still photo for a garment view.", 400);
        const color = await validateColor(value.color_variant, true);
        const url = await inspectPublicAsset(productId, value.url, value.media_type);
        const thumbnail = value.thumbnail_url ? await inspectPublicAsset(productId, value.thumbnail_url, "image") : null;
        const image = await registerPublishedProductImage({
          product_id: productId, media_type: value.media_type, url,
          alt_text: value.alt_text, thumbnail_url: thumbnail, color_variant: color, garment_view: value.garment_view,
        });
        if (!image) throw new MediaError("Asset already attached, product unavailable, or the gallery is full.", 409);
        const logged = await logProductMedia(actorId, "created", image.id, `Attached published gallery media to ${name}`);
        return mediaResponse(true, logged ? "Published asset attached." : "Asset attached. Activity logging failed.", image, 201);
      }
      if (value.action === "metadata") {
        const asset = await getProductImageById(productId, value.id);
        if (!asset) throw new MediaError("Gallery asset not found.", 404);
        const publicOnly = asset.url !== previewPath(productId, value.id);
        if (value.garment_view) {
          if (asset.media_type !== "image") throw new MediaError("Choose a still photo for a garment view.", 400);
          if (value.color_variant === undefined) await validateColor(asset.color_variant, publicOnly);
        }
        const color = value.color_variant === undefined ? undefined : await validateColor(value.color_variant, publicOnly);
        const thumbnail = value.thumbnail_url ? await inspectPublicAsset(productId, value.thumbnail_url, "image") : value.thumbnail_url;
        const image = await updateProductImage(productId, value.id, {
          alt_text: value.alt_text, color_variant: color, thumbnail_url: thumbnail, garment_view: value.garment_view,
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
    const { searchParams } = new URL(request.url);
    const publish = searchParams.get("publish") === "1";
    const color = await validateColor(searchParams.get("color"), publish);
    const bytes = await limitedBytes(request, maxProductAssetBytes);
    const asset = validateAsset(bytes, contentType);
    if (!asset) throw new MediaError("The file header does not match the selected media format.", 400);
    const id = crypto.randomUUID();
    if (publish) {
      if (!isActive) throw new MediaError("Make this product visible or upload as a private draft.", 409);
      const [room] = await db`SELECT 1 WHERE (SELECT COUNT(*) FROM product_images WHERE product_id=${productId}) < 100`;
      if (!room) throw new MediaError("The product gallery is full.", 409);
      const media = await prepareProductMedia(productId, id, bytes, asset.mime);
      const [attached] = await db.batch([
        { query: `INSERT INTO product_images (id,product_id,media_type,url,thumbnail_url,color_variant,sort_order)
          SELECT ?,?,?,?,?,?,(SELECT COALESCE(MAX(sort_order),-1)+1 FROM product_images WHERE product_id=?)
          WHERE EXISTS (SELECT 1 FROM products WHERE id=? AND is_active=1)
            AND (SELECT COUNT(*) FROM product_images WHERE product_id=?) < 100`,
          params: [id, productId, media.media_type, media.url, media.thumbnail_url, color, productId, productId, productId] },
        { query: `INSERT INTO admin_activity_log (id,admin_user_id,action,entity_type,entity_id,summary)
          SELECT ?,?,'created','product_image',id,? FROM product_images WHERE id=? AND product_id=?`,
          params: [crypto.randomUUID(), actorId, `Uploaded storefront media for ${name}`.slice(0, 500), id, productId] },
      ]);
      if (attached !== 1) throw new MediaError("The gallery filled up or the product was removed before the file could be attached.", 409);
      const response = mediaResponse(true, "Media uploaded and attached. It is visible when the product is live.", await getProductImages(productId), 201);
      response.headers.set("X-Product-Image-Id", id);
      return response;
    }
    const objectKey = `cms-product-private/${productId}/${id}.${asset.extension}`;
    let storage;
    try { storage = privateObjectBucket(); }
    catch (error) {
      if (!(error instanceof ConfigurationError)) throw error;
      return mediaResponse(false, "Private upload storage is not configured. This file was not saved. Ask the owner to check the private media bucket and credentials, then retry here.", { canRetry: true }, 503);
    }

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
      await storage.put(objectKey, asset.mime, bytes);
      await db.batch([
        { query: `INSERT INTO product_images (id,product_id,media_type,url,color_variant,sort_order)
          VALUES (?,?,?,?,?,(SELECT COALESCE(MAX(sort_order),-1) + 1 FROM product_images WHERE product_id=?))`,
          params: [id, productId, asset.media, previewPath(productId, id), color, productId] },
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
