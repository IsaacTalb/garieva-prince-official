"use client";

import { Film, Upload } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { accept, getMediaType, limit, MAX_PRODUCT_UPLOAD_BATCH, type ProductUpload } from "./catalog-create-asset-queue";
import styles from "./catalog-create-asset.module.css";

export function CatalogCreateAssetField({ file, onChange, attachDirectly = false, editing = false }: {
  file: File | null;
  attachDirectly?: boolean;
  editing?: boolean;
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
        <Upload size={18} aria-hidden="true" /> {editing ? "Choose a photo, video or GIF" : <>Add a photo, video, or GIF <small>Optional</small></>}
      </label>
      <p id={helpId}>{editing ? "The selected file becomes the cover when you save it." : attachDirectly ? "The file will be uploaded and attached as the new drop cover." : "Select a file now. It will upload as a private draft when the new record is saved."}</p>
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

export function ProductUploadField({ entries, onChange, disabled, label = "Choose product photos, videos or GIFs" }: {
  entries: ProductUpload[];
  onChange: (entries: ProductUpload[]) => void;
  disabled?: boolean;
  label?: string;
}) {
  const help = useId();
  const input = useId();
  const [selectionError, setSelectionError] = useState("");
  const [dragging, setDragging] = useState(false);
  const current = entries.find(({ status }) => status === "uploading");
  const done = entries.filter(({ status }) => status === "done" || status === "private" || status === "unconfirmed").length;
  function select(files: FileList | File[]) {
    if (disabled) return;
    const next = [...entries];
    const issues: string[] = [];
    for (const file of Array.from(files)) {
      if (!getMediaType(file) || file.size < 1 || file.size > limit) {
        issues.push(`${file.name}: unsupported file or larger than 5 MiB.`);
        continue;
      }
      if (next.some((entry) => entry.file.name === file.name && entry.file.size === file.size
        && entry.file.lastModified === file.lastModified)) continue;
      if (next.length >= MAX_PRODUCT_UPLOAD_BATCH) {
        issues.push(`Choose up to ${MAX_PRODUCT_UPLOAD_BATCH} files per batch.`);
        break;
      }
      next.push({ key: crypto.randomUUID(), file, status: "queued" });
    }
    setSelectionError(issues.join(" "));
    onChange(next);
  }

  return (
    <div className={styles.media} data-over={dragging}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); if (!disabled) setDragging(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDragging(false); select(e.dataTransfer.files); } }}>
      <label className={styles.label} htmlFor={input}><Upload size={18} aria-hidden="true" />{label}</label>
      <p id={help}>Select or drop up to {MAX_PRODUCT_UPLOAD_BATCH} files. JPEG, PNG, WebP, GIF, MP4 or WebM, up to 5 MiB each.</p>
      <input id={input} type="file" multiple accept={accept} aria-describedby={help} disabled={disabled}
        onChange={(e) => { if (e.currentTarget.files) select(e.currentTarget.files); e.currentTarget.value = ""; }} />
      {selectionError && <p role="alert">{selectionError}</p>}
      {entries.length > 0 && <>
        <p role="status">{done} of {entries.length} files processed.{current ? ` ${current.message} ${current.file.name}` : ""}</p>
        <ul className={styles.queue}>
          {entries.map((entry) => <li key={entry.key} className={styles.selection}>
            <QueuedPreview file={entry.file} />
            <p>{entry.file.name}</p>
            <p>{entry.message ?? "Ready to upload"}</p>
            {!disabled && (entry.status === "queued" || entry.status === "failed") && <button type="button" className="outline-button"
              aria-label={`Remove ${entry.file.name}`} onClick={() => onChange(entries.filter(({ key }) => key !== entry.key))}>Remove</button>}
          </li>)}
        </ul>
      </>}
    </div>
  );
}

function QueuedPreview({ file }: { file: File }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    const frame = requestAnimationFrame(() => setUrl(objectUrl));
    return () => { cancelAnimationFrame(frame); URL.revokeObjectURL(objectUrl); };
  }, [file]);
  if (!url) return null;
  if (getMediaType(file).startsWith("video/")) return <video src={url} controls preload="metadata" aria-label={`${file.name} preview`} />;
  // eslint-disable-next-line @next/next/no-img-element -- Browser-local blob cannot be optimized.
  return <img src={url} alt="" loading="lazy" />;
}
