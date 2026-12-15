import { getCloudflareContext } from "@opennextjs/cloudflare";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { z } from "zod";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { isCrossOriginWrite } from "@/lib/auth/request-origin";
import { isAssetMime, limitedBytes, maxProductAssetBytes, MediaError, productIdSchema, validateAsset } from "@/lib/admin/product-gallery-validation";
import { createAdminActivityLog } from "@/lib/db/d1/activity_log";
import { getDatabase } from "@/lib/db/d1/client";
import { getR2, getPrivateR2BucketName } from "@/lib/r2/client";
import { normalizeProductImage, type ProductImageTransforms } from "@/lib/admin/product-image-transform";
import { putPublicProductFile } from "@/lib/r2/product-media-bucket";
import { getCampaignCover, saveCampaignCover } from "@/lib/db/d1/campaign-covers";
import { campaignCoverSchema, campaignKindSchema } from "@/schemas/campaign-cover";

const noStore = { "Cache-Control": "private, no-store" };
function json(success: boolean, message: string, data: unknown, status = 200) {
  return Response.json({ success, message, data }, { status, headers: noStore });
}
function fail(error: unknown) {
  if (error instanceof AccessError || error instanceof MediaError) return json(false, error.message, null, error.status);
  return json(false, "Campaign draft storage is unavailable.", null, 503);
}
async function authorize(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (isCrossOriginWrite(request.method, request.headers, host ? `${url.protocol}//${host}` : url.origin)) {
    throw new MediaError("Cross-origin request denied.", 403);
  }
  const actor = await requireAdmin();
  const params = z.object({ kind: campaignKindSchema, id: productIdSchema }).safeParse({
    kind: url.searchParams.get("kind"), id: url.searchParams.get("id"),
  });
  if (!params.success) throw new MediaError("Invalid campaign.", 400);
  const { kind, id } = params.data;
  const db = getDatabase();
  const [campaign] = kind === "collections"
    ? await db`SELECT id FROM collections WHERE id = ${id} AND deleted_at IS NULL`
    : await db`SELECT id FROM drops WHERE id = ${id} AND deleted_at IS NULL`;
  if (!campaign) throw new MediaError("Campaign not found.", 404);
  return { db, actor, kind, id, url, collection: kind === "collections" ? id : null, drop: kind === "drops" ? id : null };
}
async function logDraft(actor: string, asset: string, action: "created" | "deleted", message: string) {
  try {
    await createAdminActivityLog({ admin_user_id: actor, action, entity_type: "campaign_cover_draft", entity_id: asset, summary: message });
    return message;
  } catch {
    return `${message} The activity log could not be updated.`;
  }
}
function draftEntry(url: URL, id: string, mime: string) {
  const search = new URLSearchParams({ kind: url.searchParams.get("kind") ?? "", id: url.searchParams.get("id") ?? "", asset: id });
  return { id, url: `/api/admin/campaign-cover/draft?${search}`, media_type: mime.startsWith("video/") ? "video" : mime === "image/gif" ? "gif" : "image" };
}
const focalSchema = z.strictObject({ x: z.coerce.number().int().min(0).max(100), y: z.coerce.number().int().min(0).max(100) });

function focalFrom(url: URL) {
  const focal = focalSchema.safeParse({ x: url.searchParams.get("x") ?? "50", y: url.searchParams.get("y") ?? "50" });
  if (!focal.success) throw new MediaError("Use crop values from 0 to 100.", 400);
  return focal.data;
}
function dropCoverObjectKey(id: string, asset: string, file: NonNullable<ReturnType<typeof validateAsset>>) {
  return `campaign/drops/${id}/${asset}.${file.media === "video" ? file.extension : "webp"}`;
}
async function attachDropCover(id: string, key: string, bytes: Uint8Array, file: NonNullable<ReturnType<typeof validateAsset>>, focal: { x: number; y: number }) {
  const url = `/media/drop-covers/${id}/${key.split("/").at(-1)}`;
  const previous = await getCampaignCover("drops", id);
  const draft = campaignCoverSchema.safeParse({ media_type: file.media, media_url: url, alt_text: previous?.alt_text ?? null, focal_x: focal.x, focal_y: focal.y });
  if (!draft.success) throw new MediaError("Could not register this drop cover.", 400);
  let publicBytes = bytes;
  let mime: string = file.mime;
  if (file.media !== "video") {
    let binding: ProductImageTransforms | undefined;
    try { binding = (getCloudflareContext().env as { IMAGES?: ProductImageTransforms }).IMAGES; } catch { /* Worker-only processing. */ }
    if (!binding) throw new MediaError("Photo processing is unavailable.", 503);
    try { publicBytes = await normalizeProductImage(binding, new Blob([new Uint8Array(bytes)]).stream(), file.media === "gif"); }
    catch { throw new MediaError("Photo processing rejected this file.", 422); }
    mime = "image/webp";
  }
  try { await putPublicProductFile(key, publicBytes, mime); }
  catch { throw new MediaError("Could not store the drop cover. Your existing cover was not changed.", 503); }
  if (!await saveCampaignCover("drops", id, draft.data)) throw new MediaError("This drop is not available.", 409);
  return { cover: draft.data, replaced: Boolean(previous) };
}

async function getSavedDropFile(db: ReturnType<typeof getDatabase>, id: string, savedAsset: string) {
  if (!z.uuid().safeParse(savedAsset).success) throw new MediaError("Choose a saved drop upload.", 400);
  const [row] = await db`SELECT object_key, content_type FROM campaign_cover_drafts WHERE id=${savedAsset} AND drop_id=${id}
    AND state='ready' AND object_key GLOB 'cms-campaign-private/*'`;
  const key = String(row?.object_key ?? "");
  if (!row || !isAssetMime(row.content_type) || !key.startsWith(`cms-campaign-private/drops/${id}/${savedAsset}.`)) {
    throw new MediaError("Saved upload not found for this drop.", 404);
  }
  const object = await getR2().send(new GetObjectCommand({ Bucket: getPrivateR2BucketName(), Key: key }))
    .catch(() => { throw new MediaError("Could not open the saved upload. Your existing cover was not changed.", 503); });
  if (!object.Body) throw new MediaError("Saved file not found.", 404);
  return { bytes: await limitedBytes({ headers: new Headers(), body: object.Body.transformToWebStream() }, maxProductAssetBytes), mime: row.content_type };
}

export async function POST(request: Request) {
  try {
    const { db, actor, kind, id, collection, drop, url } = await authorize(request);
    const direct = kind === "drops" && url.searchParams.get("attach") === "1";
    const savedAsset = url.searchParams.get("asset");
    if (savedAsset !== null && !direct) throw new MediaError("Choose a saved drop upload.", 400);
    const focal = direct ? focalFrom(url) : null;
    const { bytes, mime } = savedAsset === null
      ? { bytes: await limitedBytes(request, maxProductAssetBytes), mime: request.headers.get("content-type") }
      : await getSavedDropFile(db, id, savedAsset);
    const file = validateAsset(bytes, mime);
    if (!file) throw new MediaError("Choose a valid JPG, PNG, WebP, GIF, MP4 or WebM.", 400);
    const asset = crypto.randomUUID();
    const key = direct ? dropCoverObjectKey(id, asset, file) : `cms-campaign-private/${kind}/${id}/${asset}.${file.extension}`;
    // Both upload paths share the upload-rate ledger. Only private objects count toward the draft limit.
    const [reservation] = await db`
      INSERT INTO campaign_cover_drafts (id, collection_id, drop_id, actor_user_id, object_key, content_type, byte_length, state)
      SELECT ${asset}, ${collection}, ${drop}, ${actor.id}, ${key}, ${file.mime}, ${bytes.byteLength}, 'reserved'
      WHERE (${direct ? 1 : 0} = 1 OR (SELECT count(*) FROM campaign_cover_drafts
              WHERE (collection_id = ${collection} OR drop_id = ${drop}) AND object_key GLOB 'cms-campaign-private/*'
              AND state IN ('reserved','ready')) < 10)
        AND ((SELECT count(*) FROM campaign_cover_drafts WHERE actor_user_id = ${actor.id}
              AND datetime(created_at) > datetime('now','-1 minute')) < 8)
      RETURNING id
    `;
    if (!reservation) throw new MediaError(direct ? "Upload limit reached. Try again in a minute." : "Draft limit reached. Remove a draft or try again in a minute.", 429);
    if (focal) {
      try {
        const attached = await attachDropCover(id, key, bytes, file, focal);
        const message = await logDropCover(actor.id, id, attached.replaced);
        try { await db`UPDATE campaign_cover_drafts SET state='ready' WHERE id=${asset} AND state='reserved'`; } catch { /* Keep the confirmed attachment. */ }
        return json(true, message, { cover: attached.cover }, 201);
      } catch (error) {
        try { await db`UPDATE campaign_cover_drafts SET state='failed' WHERE id=${asset} AND state='reserved'`; } catch { /* Keep the original error. */ }
        throw error;
      }
    }
    try {
      const privateBucket = getPrivateR2BucketName();
      const r2 = getR2();
      await r2.send(new PutObjectCommand({ Bucket: privateBucket, Key: key, ContentType: file.mime, Body: bytes, CacheControl: "private, no-store" }));
      const [ready] = await db`UPDATE campaign_cover_drafts SET state='ready' WHERE id=${asset} AND state='reserved' RETURNING id`;
      if (!ready) throw new Error("Reservation no longer available.");
    } catch {
      try { await getR2().send(new DeleteObjectCommand({ Bucket: getPrivateR2BucketName(), Key: key })); } catch { /* Preserve the upload error. */ }
      await db`UPDATE campaign_cover_drafts SET state='failed' WHERE id=${asset} AND state='reserved'`;
      throw new MediaError("Private upload failed. The published cover was not changed.", 503);
    }
    return json(true, await logDraft(actor.id, asset, "created", "Private draft uploaded. The published cover was not changed."), draftEntry(url, asset, file.mime), 201);
  } catch (error) { return fail(error); }
}
async function logDropCover(actor: string, id: string, replaced: boolean) {
  const message = "Drop cover saved.";
  try {
    await createAdminActivityLog({ admin_user_id: actor, action: replaced ? "updated" : "created", entity_type: "drop_cover", entity_id: id, summary: message });
    return message;
  } catch {
    return `${message} The activity log could not be updated.`;
  }
}

export async function GET(request: Request) {
  try {
    const { db, kind, id, collection, drop, url } = await authorize(request);
    const asset = url.searchParams.get("asset");
    if (!asset) {
      const rows = await db`SELECT id, content_type FROM campaign_cover_drafts WHERE (collection_id=${collection} OR drop_id=${drop}) AND state='ready' AND object_key GLOB 'cms-campaign-private/*' ORDER BY created_at DESC, id DESC LIMIT 10`;
      return json(true, "Campaign drafts loaded.", rows.filter((row) => isAssetMime(row.content_type)).map((row) => draftEntry(url, row.id, row.content_type)));
    }
    if (!z.uuid().safeParse(asset).success) throw new MediaError("Invalid draft.", 400);
    const [row] = await db`SELECT object_key, content_type FROM campaign_cover_drafts WHERE id=${asset} AND (collection_id=${collection} OR drop_id=${drop}) AND state='ready'`;
    if (!row || !isAssetMime(row.content_type) || !String(row.object_key).startsWith(`cms-campaign-private/${kind}/${id}/${asset}.`)) throw new MediaError("Draft not found.", 404);
    const requested = request.headers.get("range");
    const range = requested && /^bytes=(?:\d{1,10}-\d{0,10}|-\d{1,10})$/.test(requested) ? requested : undefined;
    const object = await getR2().send(new GetObjectCommand({
      Bucket: getPrivateR2BucketName(), Key: row.object_key, Range: range,
    })).catch((error: unknown) => { throw new MediaError("Draft preview unavailable.", error instanceof Error && error.name === "InvalidRange" ? 416 : 404); });
    if (!object.Body) throw new MediaError("Draft not found.", 404);
    const headers = new Headers({ ...noStore, "Content-Type": row.content_type, "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox", "Cross-Origin-Resource-Policy": "same-origin", "Accept-Ranges": "bytes" });
    if (object.ContentRange) headers.set("Content-Range", object.ContentRange);
    if (object.ContentLength !== undefined) headers.set("Content-Length", String(object.ContentLength));
    return new Response(object.Body.transformToWebStream(), { headers, status: object.ContentRange ? 206 : 200 });
  } catch (error) { return fail(error); }
}

export async function DELETE(request: Request) {
  try {
    const { db, actor, kind, id, collection, drop, url } = await authorize(request);
    const asset = url.searchParams.get("asset");
    if (!asset || !z.uuid().safeParse(asset).success) throw new MediaError("Invalid draft.", 400);
    const [row] = await db`SELECT object_key FROM campaign_cover_drafts WHERE id=${asset} AND (collection_id=${collection} OR drop_id=${drop}) AND state='ready'`;
    if (!row || !String(row.object_key).startsWith(`cms-campaign-private/${kind}/${id}/${asset}.`)) throw new MediaError("Draft not found.", 404);
    await getR2().send(new DeleteObjectCommand({ Bucket: getPrivateR2BucketName(), Key: row.object_key }));
    await db`DELETE FROM campaign_cover_drafts WHERE id=${asset} AND (collection_id=${collection} OR drop_id=${drop})`;
    return json(true, await logDraft(actor.id, asset, "deleted", "Private draft removed."), null);
  } catch (error) { return fail(error); }
}
