import { getDatabase } from "@/lib/db/d1/client";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getCampaignCover } from "@/lib/db/d1/campaign-covers";
import { ownedDropCoverKey } from "@/schemas/campaign-cover";
import { getPublicProductFile, headPublicProductFile } from "@/lib/r2/product-media-bucket";
import { resolveMediaRange } from "@/lib/r2/public-product-assets";

const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
type Context = { params: Promise<{ dropId: string; asset: string }> };

async function serve(request: Request, { params }: Context) {
  const { dropId, asset } = await params;
  const path = `/media/drop-covers/${dropId}/${asset}`;
  const key = ownedDropCoverKey(path, dropId);
  if (!key) return missing();
  try {
    const db = getDatabase();
    const [drop] = await db`
      SELECT status='published' AND (closes_at IS NULL OR julianday(closes_at) > julianday('now')) AS published
      FROM drops WHERE id=${dropId} AND deleted_at IS NULL
    `;
    if (!drop || (await getCampaignCover("drops", dropId))?.media_url !== path) return missing();
    const published = Number(drop.published) === 1;
    if (!published) {
      try { await requireAdmin(); }
      catch (error) { if (error instanceof AccessError) return missing(); throw error; }
    }
    const rangeHeader = request.headers.get("Range");
    const head = rangeHeader || request.method === "HEAD" ? await headPublicProductFile(key) : null;
    if ((rangeHeader || request.method === "HEAD") && !head?.size) return missing();
    const range = rangeHeader && head?.size ? resolveMediaRange(rangeHeader, head.size) : null;
    if (rangeHeader && !range) return new Response(null, { status: 416, headers: {
      "Content-Range": `bytes */${head?.size}`, "Cache-Control": "no-store",
    } });
    const file = request.method === "HEAD" ? { mime: head?.mime, length: range?.length ?? head?.size, body: null }
      : await getPublicProductFile(key, range ?? undefined);
    const expected = key.endsWith(".webp") ? "image/webp" : key.endsWith(".mp4") ? "video/mp4" : "video/webm";
    if (!file?.length || file.mime !== expected) return missing();
    const headers = new Headers({
      "Content-Type": file.mime, "Content-Length": String(file.length), "Accept-Ranges": "bytes",
      "Cache-Control": range || !published ? "private, no-store" : "public, max-age=60, s-maxage=60",
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox",
    });
    if (range) headers.set("Content-Range", `bytes ${range.offset}-${range.offset + range.length - 1}/${head?.size}`);
    return new Response(file.body, { headers, status: range ? 206 : 200 });
  } catch {
    console.error("Published drop cover delivery failed.");
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

export const GET = serve;
export const HEAD = serve;
