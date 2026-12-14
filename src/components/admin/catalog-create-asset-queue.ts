import { toast } from "sonner";

export const limit = 5 * 1024 * 1024;
const types: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  gif: "image/gif", mp4: "video/mp4", webm: "video/webm",
};
const allowedTypes = [...new Set(Object.values(types))];
export const accept = [...allowedTypes, ...Object.keys(types).map((extension) => `.${extension}`)].join(",");

export function getMediaType(file: File) {
  if (allowedTypes.includes(file.type)) return file.type;
  if (file.type && file.type !== "application/octet-stream") return "";
  return types[file.name.split(".").at(-1)?.toLowerCase() ?? ""] ?? "";
}

export async function stageCreatedCatalogAsset({ action, table, id, file, quiet = false }: {
  action: "product" | "campaign";
  table?: "collections" | "drops";
  id: string;
  file: File;
  quiet?: boolean;
}) {
  if (action === "campaign" && !table) throw new Error("The campaign type is missing.");
  const mediaType = getMediaType(file);
  if (!mediaType || file.size < 1 || file.size > limit) throw new Error("Choose a supported file up to 5 MiB.");
  const endpoint = action === "product"
    ? `/api/admin/products/${encodeURIComponent(id)}/images`
    : `/api/admin/campaign-cover/draft?${new URLSearchParams({ kind: table!, id })}`;
  const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": mediaType }, body: file })
    .catch(() => { throw new UnconfirmedUploadError("Upload could not be confirmed. Check the gallery before adding this file again."); });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.success !== true) {
    if (!result || response.status >= 500) throw new UnconfirmedUploadError("Upload could not be confirmed. Check the gallery before adding this file again.");
    throw new Error(typeof result?.message === "string" ? result.message : "Private upload failed.");
  }
  const message = typeof result.message === "string" ? result.message : "Private draft uploaded.";
  if (/activity log/i.test(message)) toast.warning(message);
  else if (!quiet) toast.success(message);
  return response.headers.get("x-product-image-id");
}

export const MAX_PRODUCT_UPLOAD_BATCH = 12;
class UnconfirmedUploadError extends Error {}

type UploadStatus = "queued" | "uploading" | "done" | "failed" | "unconfirmed" | "private";
export type ProductUpload = { key: string; file: File; status: UploadStatus; message?: string };

export async function publishProductDraft(productId: string, id: string) {
  const response = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/images`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "publish_draft", id }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.success !== true) {
    throw new Error(typeof result?.message === "string" ? result.message : "Publication could not be confirmed. Check the gallery.");
  }
  if (typeof result.message === "string" && /activity log/i.test(result.message)) toast.warning(result.message);
}

export async function runProductUploads(id: string, entries: ProductUpload[], publishPhotos: boolean,
  update: (key: string, status: UploadStatus, message?: string) => void) {
  const ready = entries.filter(({ status }) => status === "queued" || status === "failed");
  let needsReview = entries.some(({ status }) => status === "unconfirmed" || status === "private");
  let failed = false;
  for (const { key, file } of ready) {
    update(key, "uploading", "Uploading privately…");
    let draftId: string | null;
    try {
      draftId = await stageCreatedCatalogAsset({ action: "product", id, file, quiet: true });
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "Private upload failed.";
      const uncertain = cause instanceof UnconfirmedUploadError;
      if (uncertain) needsReview = true;
      else failed = true;
      update(key, uncertain ? "unconfirmed" : "failed", reason);
      continue;
    }
    if (publishPhotos && !getMediaType(file).startsWith("video/")) {
      if (!draftId) {
        needsReview = true;
        update(key, "private", "Staged privately. Open the gallery to publish this file.");
        continue;
      }
      update(key, "uploading", "Making storefront-ready…");
      try {
        await publishProductDraft(id, draftId);
        update(key, "done", "Storefront-ready");
      } catch (cause) {
        needsReview = true;
        update(key, "private", cause instanceof Error ? `Private upload complete. ${cause.message}` : "Private upload complete. Check the gallery for publication status.");
      }
    } else {
      update(key, "done", publishPhotos ? "Video staged privately" : "Staged privately");
    }
  }
  return { needsReview, failed, attempted: ready.length };
}
