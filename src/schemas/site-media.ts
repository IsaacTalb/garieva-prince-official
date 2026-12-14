const pathPattern = /^\/media\/site-assets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(webp|mp4|webm)$/;
export const siteMediaPrefix = "/media/site-assets/";
export type SiteAssetExtension = "webp" | "mp4" | "webm";
export type SiteAssetType = "image" | "gif" | "video";

export function siteAssetPath(path: string) {
  const match = pathPattern.exec(path);
  if (!match) return null;
  const [, id, extension] = match as unknown as [string, string, SiteAssetExtension];
  const mime = extension === "webp" ? "image/webp" : extension === "mp4" ? "video/mp4" : "video/webm";
  return { id, extension, mime, key: `cms-site-assets/${id}.${extension}` };
}

export function siteAssetStill(path: string) {
  return siteAssetPath(path)?.extension === "webp" ? `${path}?still=1` : null;
}
