import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { z } from "zod";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { isCrossOriginWrite } from "@/lib/auth/request-origin";
import { isAssetMime, limitedBytes, maxProductAssetBytes, MediaError, productIdSchema, validateAsset } from "@/lib/admin/product-gallery-validation";
import { createAdminActivityLog } from "@/lib/db/d1/activity_log";
import { getDatabase } from "@/lib/db/d1/client";
import { getR2, getR2Configuration } from "@/lib/r2/client";
import { campaignKindSchema } from "@/schemas/campaign-cover";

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
export async function POST(request: Request) {
  try {
    const { db, actor, kind, id, collection, drop, url } = await authorize(request);
    const bytes = await limitedBytes(request, maxProductAssetBytes);
    const file = validateAsset(bytes, request.headers.get("content-type"));
    if (!file) throw new MediaError("Choose a valid JPG, PNG, WebP, GIF, MP4 or WebM.", 400);
    const storage = getR2Configuration();
    const r2 = getR2();
    const asset = crypto.randomUUID();
    const key = `cms-campaign-private/${kind}/${id}/${asset}.${file.extension}`;
    const [reservation] = await db`
      INSERT INTO campaign_cover_drafts (id, collection_id, drop_id, actor_user_id, object_key, content_type, byte_length, state)
      SELECT ${asset}, ${collection}, ${drop}, ${actor.id}, ${key}, ${file.mime}, ${bytes.byteLength}, 'reserved'
      WHERE ((SELECT count(*) FROM campaign_cover_drafts WHERE (collection_id = ${collection} OR drop_id = ${drop})
              AND state IN ('reserved','ready')) < 10)
        AND ((SELECT count(*) FROM campaign_cover_drafts WHERE actor_user_id = ${actor.id}
              AND datetime(created_at) > datetime('now','-1 minute')) < 8)
      RETURNING id
    `;
    if (!reservation) throw new MediaError("Draft limit reached. Remove a draft or try again in a minute.", 429);
    try {
      await r2.send(new PutObjectCommand({ Bucket: storage.R2_PRIVATE_BUCKET_NAME, Key: key, ContentType: file.mime, Body: bytes, CacheControl: "private, no-store" }));
      const [ready] = await db`UPDATE campaign_cover_drafts SET state='ready' WHERE id=${asset} AND state='reserved' RETURNING id`;
      if (!ready) throw new Error("Reservation no longer available.");
    } catch {
      await r2.send(new DeleteObjectCommand({ Bucket: storage.R2_PRIVATE_BUCKET_NAME, Key: key })).catch(() => undefined);
      await db`UPDATE campaign_cover_drafts SET state='failed' WHERE id=${asset} AND state='reserved'`;
      throw new MediaError("Private upload failed. The published cover was not changed.", 503);
    }
    return json(true, await logDraft(actor.id, asset, "created", "Private draft uploaded. The published cover was not changed."), draftEntry(url, asset, file.mime), 201);
  } catch (error) { return fail(error); }
}
export async function GET(request: Request) {
  try {
    const { db, kind, id, collection, drop, url } = await authorize(request);
    const asset = url.searchParams.get("asset");
    if (!asset) {
      const rows = await db`SELECT id, content_type FROM campaign_cover_drafts WHERE (collection_id=${collection} OR drop_id=${drop}) AND state='ready' ORDER BY created_at DESC, id DESC LIMIT 10`;
      return json(true, "Campaign drafts loaded.", rows.filter((row) => isAssetMime(row.content_type)).map((row) => draftEntry(url, row.id, row.content_type)));
    }
    if (!z.uuid().safeParse(asset).success) throw new MediaError("Invalid draft.", 400);
    const [row] = await db`SELECT object_key, content_type FROM campaign_cover_drafts WHERE id=${asset} AND (collection_id=${collection} OR drop_id=${drop}) AND state='ready'`;
    if (!row || !isAssetMime(row.content_type) || !String(row.object_key).startsWith(`cms-campaign-private/${kind}/${id}/${asset}.`)) throw new MediaError("Draft not found.", 404);
    const requested = request.headers.get("range");
    const range = requested && /^bytes=(?:\d{1,10}-\d{0,10}|-\d{1,10})$/.test(requested) ? requested : undefined;
    const object = await getR2().send(new GetObjectCommand({
      Bucket: getR2Configuration().R2_PRIVATE_BUCKET_NAME, Key: row.object_key, Range: range,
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
    await getR2().send(new DeleteObjectCommand({ Bucket: getR2Configuration().R2_PRIVATE_BUCKET_NAME, Key: row.object_key }));
    await db`DELETE FROM campaign_cover_drafts WHERE id=${asset} AND (collection_id=${collection} OR drop_id=${drop})`;
    return json(true, await logDraft(actor.id, asset, "deleted", "Private draft removed."), null);
  } catch (error) { return fail(error); }
}
