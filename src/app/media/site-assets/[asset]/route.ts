import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { getPublicProductFile, headPublicProductFile } from "@/lib/r2/product-media-bucket";
import { resolveMediaRange } from "@/lib/r2/public-product-assets";
import { siteAssetPath, siteMediaPrefix } from "@/schemas/site-media";

const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
type Context = { params: Promise<{ asset: string }> };

async function serve(request: Request, { params }: Context) {
  const path = `${siteMediaPrefix}${(await params).asset}`;
  const asset = siteAssetPath(path);
  if (!asset) return missing();
  try {
    const still = new URL(request.url).searchParams.get("still") === "1";
    const db = getDatabase();
    const [item] = await db`
      SELECT EXISTS(SELECT 1 FROM homepage_content WHERE media_url=${path} AND is_active=1
        AND (starts_at IS NULL OR julianday(starts_at)<=julianday('now'))
        AND (ends_at IS NULL OR julianday(ends_at)>=julianday('now'))) OR
        EXISTS(SELECT 1 FROM homepage_cover WHERE json_valid(settings_json) AND json_extract(settings_json,'$.mode')='media'
          AND (json_extract(settings_json,'$.mediaUrl')=${path} OR json_extract(settings_json,'$.posterUrl')=${path})) OR
        EXISTS(SELECT 1 FROM homepage_coming_soon WHERE json_extract(published_json,'$.mediaUrl')=${path}
          AND julianday(json_extract(published_json,'$.launchAt'))>julianday('now')) AS published, media_type
      FROM site_media WHERE id=${asset.id} AND extension=${asset.extension} AND state='ready'
    `;
    if (!item) return missing();
    if (still && item.media_type !== "gif") return missing();
    const published = Number(item.published) === 1;
    if (!published) {
      try { await requireAdmin(); }
      catch (error) { if (error instanceof AccessError) return missing(); throw error; }
    }
    const key = still ? `cms-site-assets/${asset.id}-still.webp` : asset.key;
    const requested = request.headers.get("range");
    const head = requested || request.method === "HEAD" ? await headPublicProductFile(key) : null;
    if ((requested || request.method === "HEAD") && (!head?.size || head.mime !== asset.mime)) return missing();
    const range = requested && head?.size ? resolveMediaRange(requested, head.size) : null;
    if (requested && !range) return new Response(null, { status: 416, headers: {
      "Content-Range": `bytes */${head?.size}`, "Cache-Control": "no-store",
    } });
    const file = request.method === "HEAD" ? { mime: head?.mime, length: range?.length ?? head?.size, body: null }
      : await getPublicProductFile(key, range ?? undefined);
    if (!file?.length || file.mime !== asset.mime || (request.method !== "HEAD" && !file.body)) return missing();
    const headers = new Headers({
      "Content-Type": file.mime,
      "Content-Length": String(file.length),
      "Accept-Ranges": "bytes",
      // Each request rechecks publication so that unpublishing does not leave a fresh cached response.
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    });
    if (range) headers.set("Content-Range", `bytes ${range.offset}-${range.offset + range.length - 1}/${head?.size}`);
    return new Response(file.body, { headers, status: range ? 206 : 200 });
  } catch {
    console.error("Site media delivery failed.");
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

export const GET = serve;
export const HEAD = serve;
