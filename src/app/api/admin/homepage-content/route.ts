import { z } from "zod";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { isCrossOriginWrite } from "@/lib/auth/request-origin";
import { createAdminActivityLog } from "@/lib/db/d1/activity_log";
import { assertSiteAssetReady } from "@/lib/admin/site-media";
import { MediaError } from "@/lib/admin/product-gallery-validation";
import {
  createHomepageContent,
  deleteHomepageContent,
  getHomepageContentById,
  listHomepageContent,
  reorderHomepageContent,
  updateHomepageContent,
} from "@/lib/db/d1/homepage_content";
import {
  createHomepageContentSchema,
  homepageContentReorderSchema,
  updateHomepageContentSchema,
} from "@/schemas/homepage-content";

const idSchema = z.string().min(1).max(128);
const patchSchema = z.strictObject({ id: idSchema, values: updateHomepageContentSchema });
const deleteSchema = z.strictObject({ id: idSchema });

function reply(success: boolean, message: string, data: unknown = null, status = 200) {
  return Response.json({ success, message, data }, { status, headers: { "Cache-Control": "no-store" } });
}

function validationMessage(error: z.ZodError) {
  const issue = error.issues[0];
  return issue?.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue?.message ?? "Review the submitted fields.";
}

async function logSuccess(
  actorId: string,
  action: "created" | "updated" | "deleted",
  entityId: string,
  summary: string,
  message: string,
  data: unknown,
  status = 200,
) {
  try {
    await createAdminActivityLog({
      admin_user_id: actorId,
      action,
      entity_id: entityId,
      entity_type: "homepage_content",
      summary,
    });
    return reply(true, message, data, status);
  } catch {
    console.error("Homepage content activity could not be recorded.");
    return reply(true, `${message} The activity log could not be updated.`, data, status);
  }
}

function handleError(error: unknown) {
  if (error instanceof AccessError || error instanceof MediaError) return reply(false, error.message, null, error.status);
  if (error instanceof Error && /CHECK constraint failed/i.test(error.message)) {
    return reply(false, "The update violates a content or scheduling rule. Check the start and end times.", null, 409);
  }
  if (error instanceof Error && /no such table/i.test(error.message)) {
    return reply(false, "Homepage content storage is not ready. Apply the CMS migration first.", null, 503);
  }
  console.error("Homepage content administration failed.");
  return reply(false, "Homepage content could not be changed. Please retry.", null, 500);
}

function deniesOrigin(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  return isCrossOriginWrite(request.method, request.headers, host ? `${url.protocol}//${host}` : url.origin);
}

export async function GET() {
  try {
    await requireAdmin();
    return reply(true, "Homepage content loaded.", await listHomepageContent());
  } catch (error) { return handleError(error); }
}

export async function POST(request: Request) {
  if (deniesOrigin(request)) return reply(false, "Cross-origin request denied.", null, 403);
  try {
    const actor = await requireAdmin();
    const parsed = createHomepageContentSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return reply(false, validationMessage(parsed.error), null, 400);
    const { media_type, media_url } = parsed.data;
    if (Boolean(media_type) !== Boolean(media_url)) throw new MediaError("Choose a media type and upload a matching file.", 400);
    if (media_type && media_url) await assertSiteAssetReady(media_url, media_type);
    const row = await createHomepageContent(parsed.data);
    return await logSuccess(actor.id, "created", row.id, `Created ${row.section} block`, "Content block created.", row, 201);
  } catch (error) { return handleError(error); }
}

export async function PATCH(request: Request) {
  if (deniesOrigin(request)) return reply(false, "Cross-origin request denied.", null, 403);
  try {
    const actor = await requireAdmin();
    const parsed = patchSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return reply(false, validationMessage(parsed.error), null, 400);
    if (Object.keys(parsed.data.values).length === 0) return reply(false, "Provide a value to update.", null, 400);
    const values = parsed.data.values;
    if (values.media_url !== undefined || values.media_type !== undefined) {
      const previous = await getHomepageContentById(parsed.data.id);
      if (!previous) return reply(false, "Content block not found.", null, 404);
      const url = values.media_url === undefined ? previous.media_url : values.media_url;
      const type = values.media_type === undefined ? previous.media_type : values.media_type;
      if (url !== previous.media_url || type !== previous.media_type) {
        if (Boolean(url) !== Boolean(type)) throw new MediaError("Choose a media type and upload a matching file.", 400);
        if (url && type) await assertSiteAssetReady(url, type);
      }
    }
    const row = await updateHomepageContent(parsed.data.id, parsed.data.values);
    if (!row) return reply(false, "Content block not found.", null, 404);
    return await logSuccess(actor.id, "updated", row.id, `Updated ${row.section} block`, "Content block updated.", row);
  } catch (error) { return handleError(error); }
}

export async function PUT(request: Request) {
  if (deniesOrigin(request)) return reply(false, "Cross-origin request denied.", null, 403);
  try {
    const actor = await requireAdmin();
    const parsed = homepageContentReorderSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return reply(false, validationMessage(parsed.error), null, 400);
    const rows = await reorderHomepageContent(parsed.data);
    if (!rows) return reply(false, "The section changed. Reload the page before reordering.", null, 409);
    const section = parsed.data.section;
    return await logSuccess(actor.id, "updated", section, `Reordered ${section} blocks`, "Section order saved.", rows);
  } catch (error) { return handleError(error); }
}

export async function DELETE(request: Request) {
  if (deniesOrigin(request)) return reply(false, "Cross-origin request denied.", null, 403);
  try {
    const actor = await requireAdmin();
    const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return reply(false, validationMessage(parsed.error), null, 400);
    const row = await getHomepageContentById(parsed.data.id);
    if (!row || !await deleteHomepageContent(row.id)) return reply(false, "Content block not found.", null, 404);
    return await logSuccess(actor.id, "deleted", row.id, `Deleted ${row.section} block`, "Content block deleted.", null);
  } catch (error) { return handleError(error); }
}
