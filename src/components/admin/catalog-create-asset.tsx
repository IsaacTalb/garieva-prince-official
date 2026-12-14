"use client";

import { Film, Upload } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import styles from "./catalog-create-asset.module.css";

const limit = 5 * 1024 * 1024;
const types: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  gif: "image/gif", mp4: "video/mp4", webm: "video/webm",
};
const allowedTypes = [...new Set(Object.values(types))];
const accept = [...allowedTypes, ...Object.keys(types).map((extension) => `.${extension}`)].join(",");

function getMediaType(file: File) {
  if (allowedTypes.includes(file.type)) return file.type;
  if (file.type && file.type !== "application/octet-stream") return "";
  return types[file.name.split(".").at(-1)?.toLowerCase() ?? ""] ?? "";
}

export function CatalogCreateAssetField({ file, onChange }: {
  file: File | null;
  onChange: (file: File | null) => void;
}) {
  const helpId = useId();
  const inputId = useId();
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    // A blob URL needs to be allocated and released in the browser, not during render.
    const frame = requestAnimationFrame(() => setPreview(url));
    return () => { cancelAnimationFrame(frame); URL.revokeObjectURL(url); };
  }, [file]);

  function select(next: File | undefined) {
    if (!next) return;
    if (!getMediaType(next) || next.size < 1 || next.size > limit) {
      setError("Choose a JPEG, PNG, WebP, GIF, MP4, or WebM file up to 5 MiB.");
      return;
    }
    setError("");
    setPreview("");
    onChange(next);
  }

  return (
    <div className={styles.media}>
      <label className={styles.label} htmlFor={inputId}>
        <Upload size={18} aria-hidden="true" /> Add a photo, video, or GIF <small>Optional</small>
      </label>
      <p id={helpId}>Select a file now. It will upload as a private draft when the new record is saved.</p>
      <input
        id={inputId} type="file" accept={accept} aria-describedby={helpId}
        onChange={(event) => { select(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }}
      />
      {error && <p role="alert">{error}</p>}
      {file && (
        <div className={styles.selection}>
          {preview && (
            getMediaType(file).startsWith("video/")
              ? <video src={preview} controls preload="metadata" aria-label="Selected video preview"><Film aria-hidden="true" /></video>
              // eslint-disable-next-line @next/next/no-img-element -- A private browser-local blob is not eligible for image optimization.
              : <img src={preview} alt="Selected upload preview" />
          )}
          <p>{file.name}</p>
          <button type="button" className="outline-button" onClick={() => { setPreview(""); setError(""); onChange(null); }}>Remove file</button>
        </div>
      )}
    </div>
  );
}

export async function stageCreatedCatalogAsset({ action, table, id, file }: {
  action: "product" | "campaign";
  table?: "collections" | "drops";
  id: string;
  file: File;
}) {
  if (action === "campaign" && !table) throw new Error("The campaign type is missing.");
  const mediaType = getMediaType(file);
  if (!mediaType || file.size < 1 || file.size > limit) throw new Error("Choose a supported file up to 5 MiB.");
  const endpoint = action === "product"
    ? `/api/admin/products/${encodeURIComponent(id)}/images`
    : `/api/admin/campaign-cover/draft?${new URLSearchParams({ kind: table!, id })}`;
  const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": mediaType }, body: file });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.success !== true) {
    throw new Error(typeof result?.message === "string" ? result.message : "Private upload failed.");
  }
  const message = typeof result.message === "string" ? result.message : "Private draft uploaded.";
  if (/activity log/i.test(message)) toast.warning(message);
  else toast.success(message);
}
