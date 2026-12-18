import { z } from "zod";
import { garmentViewSchema, productImageMediaTypeSchema, productImageUrlSchema } from "@/schemas/product-images";

export const maxProductAssetBytes = 5 * 1024 * 1024;
export const productIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
export const assetMetadata = z.strictObject({
  garment_view: garmentViewSchema.optional(),
  alt_text: z.string().max(500).nullable().optional(),
  color_variant: z.string().trim().min(1).max(100).nullable().optional(),
  thumbnail_url: productImageUrlSchema.nullable().optional(),
});
export const mediaMutation = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("register"), url: productImageUrlSchema, media_type: productImageMediaTypeSchema, ...assetMetadata.shape }),
  z.strictObject({ action: z.literal("publish_draft"), id: z.uuid() }),
  z.strictObject({ action: z.literal("restore_draft"), id: z.uuid(), color_variant: assetMetadata.shape.color_variant }),
  z.strictObject({ action: z.literal("metadata"), id: z.uuid(), ...assetMetadata.shape }).refine(
    ({ alt_text, color_variant, thumbnail_url, garment_view }) => [alt_text, color_variant, thumbnail_url, garment_view].some((value) => value !== undefined),
  ),
  z.strictObject({ action: z.literal("primary"), id: z.uuid() }),
  z.strictObject({ action: z.literal("reorder"), ids: z.array(z.uuid()).min(1).max(100) }),
  z.strictObject({ action: z.literal("delete"), id: z.uuid() }),
]);

const typeForMime = {
  "image/jpeg": { media: "image", extension: "jpg" },
  "image/png": { media: "image", extension: "png" },
  "image/webp": { media: "image", extension: "webp" },
  "image/gif": { media: "gif", extension: "gif" },
  "video/mp4": { media: "video", extension: "mp4" },
  "video/webm": { media: "video", extension: "webm" },
} as const;
type Mime = keyof typeof typeForMime;

export function validateAsset(bytes: Uint8Array, mime: string | null) {
  if (!mime || !Object.hasOwn(typeForMime, mime) || bytes.length < 12) return null;
  const text = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));
  const has = (signature: number[]) => signature.every((value, index) => bytes[index] === value);
  const signatures: Record<Mime, boolean> = {
    "image/jpeg": has([255, 216, 255]),
    "image/png": has([137, 80, 78, 71, 13, 10, 26, 10]),
    "image/webp": text(0, 4) === "RIFF" && text(8, 12) === "WEBP",
    "image/gif": text(0, 6) === "GIF87a" || text(0, 6) === "GIF89a",
    "video/mp4": text(4, 8) === "ftyp" && bytes.length >= 16,
    "video/webm": has([26, 69, 223, 163]) && text(0, Math.min(96, bytes.length)).includes("webm"),
  };
  return signatures[mime as Mime] ? { ...typeForMime[mime as Mime], mime: mime as Mime } : null;
}

export function isAssetMime(value: string | undefined): value is Mime {
  return !!value && Object.hasOwn(typeForMime, value);
}

export class MediaError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function limitedBytes(request: Pick<Request, "headers" | "body">, limit: number) {
  if (Number(request.headers.get("content-length")) > limit) throw new MediaError("Upload exceeds the allowed size.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new MediaError("A request body is required.", 400);
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel().catch(() => undefined);
        throw new MediaError("Upload exceeds the allowed size.", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

export function previewPath(productId: string, imageId: string) {
  return `/api/admin/products/${encodeURIComponent(productId)}/images/${imageId}/file`;
}

export function canonicalPublicUrl(url: string, configuredBase: string, productId: string) {
  let candidate: URL;
  try { candidate = new URL(url); }
  catch { throw new MediaError("A published HTTPS product asset is required.", 400); }
  const base = new URL(configuredBase);
  const root = `${base.pathname.replace(/\/$/, "")}/`;
  if (candidate.origin !== base.origin || !candidate.pathname.startsWith(root) || candidate.search || candidate.hash
    || candidate.username || candidate.password) {
    throw new MediaError("Use an existing published asset from the configured public media bucket.", 400);
  }
  let key: string;
  try { key = decodeURIComponent(candidate.pathname.slice(root.length)); }
  catch { throw new MediaError("Invalid public media path.", 400); }
  if (!key || !/^[a-zA-Z0-9_./-]+$/.test(key) || key.split("/").some((part) => !part || part === "." || part === "..")
    || !["product", "garieva-prince/media/products"].some((prefix) => key.startsWith(`${prefix}/${productId}/`))) {
    throw new MediaError("Use an existing product asset from the public media bucket.", 400);
  }
  return { url: `${base.origin}${root}${key}`, key };
}


/** Resolve a color name already loaded for this product. The caller scopes it to draft or public use. */
export function resolveGalleryColor(colors: string[], input: string | null | undefined): string | null {
  const names = new Map<string, string>();
  for (const color of colors) {
    const name = color.trim();
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  const requested = input?.trim();
  if (!requested) {
    if (names.size > 1) throw new MediaError("Choose an existing product colorway for this media.", 400);
    return null;
  }
  const canonical = requested.length <= 100 ? names.get(requested.toLowerCase()) : undefined;
  if (!canonical) throw new MediaError("Choose a colorway that belongs to this product.", 400);
  return canonical;
}

/** Only exact, product-scoped keys from our two private upload flows may be previewed. */
export function privateGalleryObjectKey(productId: string, id: string, mime: string, key: string) {
  if (!productIdSchema.safeParse(productId).success || !z.uuid().safeParse(id).success || !isAssetMime(mime)) return null;
  const asset = typeForMime[mime];
  if (key === `cms-product-private/${productId}/${id}.${asset.extension}`) return asset;
  if (asset.media === "image" && key === `product-staging/${productId}/${id}`) return asset;
  return null;
}
