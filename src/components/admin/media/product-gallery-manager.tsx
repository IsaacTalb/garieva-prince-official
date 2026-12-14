"use client";

/* eslint-disable @next/next/no-img-element -- Private uploads and object URLs must bypass the public image optimizer. */
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Film, Image as ImageIcon, Plus, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { LiquidMaterial, glassHostClass } from "@/components/ui/liquid-material";
import type { ProductImage } from "@/lib/db/d1/product_images";
import styles from "./product-gallery-manager.module.css";

type Payload = { success: boolean; message: string; data: unknown };

type Props = { productId: string; colorways: string[] };
const fileTypes = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm";

export function ProductGalleryManager({ productId, colorways }: Props) {
  const heading = useId();
  const dialogHeading = useId();
  const colors = useId();
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<ProductImage[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [overUpload, setOverUpload] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [panel, setPanel] = useState<{ kind: "register" } | { kind: "edit" | "delete"; row: ProductImage } | null>(null);
  const api = `/api/admin/products/${encodeURIComponent(productId)}/images`;

  async function responsePayload(response: Response): Promise<Payload> {
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.success) throw new Error(payload?.message ?? "The gallery request failed.");
    return payload;
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch(api, { signal: controller.signal, cache: "no-store" })
      .then(responsePayload)
      .then((payload) => setRows(payload.data as ProductImage[]))
      .catch((cause: Error) => { if (cause.name !== "AbortError") setError(cause.message); });
    return () => controller.abort();
  }, [api]);

  useEffect(() => {
    if (panel && !dialog.current?.open) dialog.current?.showModal();
  }, [panel]);

  async function refresh() {
    try {
      const payload = await responsePayload(await fetch(api, { cache: "no-store" }));
      setRows(payload.data as ProductImage[]);
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Gallery unavailable."); }
  }

  async function mutate(init: RequestInit) {
    if (busy) return false;
    setBusy(true);
    try {
      const payload = await responsePayload(await fetch(api, { method: "POST", ...init }));
      toast.success(payload.message);
      if (Array.isArray(payload.data)) setRows(payload.data as ProductImage[]);
      else await refresh();
      return true;
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gallery change failed.");
      return false;
    } finally { setBusy(false); }
  }

  function update(data: object) {
    return mutate({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  }

  async function upload(file?: File) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error("Choose a file no larger than 5 MiB."); return; }
    if (!fileTypes.split(",").includes(file.type)) { toast.error("Choose a JPEG, PNG, WebP, GIF, MP4, or WebM file."); return; }
    await mutate({ headers: { "Content-Type": file.type }, body: file });
  }

  async function reorder(from: number, to: number) {
    if (!rows || from < 0 || to < 0 || to >= rows.length || from === to) return;
    const ids = rows.map((row) => row.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    await update({ action: "reorder", ids });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!panel) return;
    const fields = new FormData(event.currentTarget);
    const metadata = {
      alt_text: String(fields.get("alt") ?? "").trim() || null,
      color_variant: String(fields.get("color") ?? "").trim() || null,
      thumbnail_url: String(fields.get("poster") ?? "").trim() || null,
    };
    const done = await update(panel.kind === "register" ? {
      action: "register", url: String(fields.get("url")), media_type: String(fields.get("type")), ...metadata,
    } : panel.kind === "edit" ? { action: "metadata", id: panel.row.id, ...metadata }
      : { action: "delete", id: panel.row.id });
    if (done) dialog.current?.close();
  }

  return (
    <section className={styles.manager} aria-labelledby={heading} aria-busy={busy}>
      <header className={styles.heading}>
        <div>
          <p className="eyebrow">Product media</p>
          <h2 id={heading}>Gallery assets</h2>
          <p>Upload private previews for review, or attach an existing published R2 asset. Only published assets can appear on the storefront.</p>
        </div>
        <button type="button" disabled={busy || !rows} onClick={() => setPanel({ kind: "register" })}><Plus size={16} aria-hidden="true" /> Add published asset</button>
      </header>
      {error && <div role="alert" className={styles.feedback}><p>{error}</p><button type="button" onClick={() => void refresh()}>Retry</button></div>}
      {!error && rows === null && <p role="status">Loading gallery assets…</p>}
      <div
        className={styles.drop}
        data-over={overUpload}
        onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); setOverUpload(true); } }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOverUpload(false); }}
        onDrop={(event) => {
          event.preventDefault(); setOverUpload(false);
          if (event.dataTransfer.files.length > 1) { toast.error("Choose one file at a time."); return; }
          if (!busy && rows) void upload(event.dataTransfer.files[0]);
        }}
      >
        <Upload size={20} aria-hidden="true" />
        <div><strong>Drop one asset here</strong><p>JPEG, PNG, WebP, GIF, MP4 or WebM · up to 5 MiB</p></div>
        <input ref={input} type="file" hidden accept={fileTypes} onChange={(event) => {
          const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void upload(file);
        }} />
        <button type="button" disabled={busy || !rows} onClick={() => input.current?.click()}>Choose a file</button>
      </div>
      {rows?.some((row) => row.is_primary && row.url.startsWith("/api/admin/")) && <p className={styles.feedback}>Your primary asset is private. Choose a published asset as primary to set the storefront cover.</p>}
      {rows?.length === 0 && !error && <p className={styles.feedback}>No gallery assets yet.</p>}
      {!!rows?.length && <ol className={styles.list}>{rows.map((row, index) => (
        <li key={row.id} className={styles.card}
          onDragOver={(event) => { if (dragId && dragId !== row.id) event.preventDefault(); }}
          onDrop={(event) => {
            if (!dragId) return;
            event.preventDefault(); setDragId(null);
            void reorder(rows.findIndex((candidate) => candidate.id === dragId), index);
          }}
        >
          <div className={styles.preview}>
            {row.media_type === "video" ? (row.thumbnail_url ? <img src={row.thumbnail_url} alt={row.alt_text ?? ""} loading="lazy" />
              : <video src={row.url} controls preload="none" aria-label={row.alt_text ?? "Product video preview"} />)
              : <img src={row.url} alt={row.alt_text ?? ""} loading="lazy" />}
          </div>
          <div className={styles.meta}>
            <span>{row.media_type === "video" ? <Film size={14} aria-hidden="true" /> : <ImageIcon size={14} aria-hidden="true" />} {row.media_type}</span>
            {row.url.startsWith("/api/admin/") && <span>Private preview</span>}
            {row.is_primary && <span>{row.url.startsWith("/api/admin/") ? "Primary preview" : "Primary"}</span>}
          </div>
          <p title={row.alt_text ?? undefined}>{row.alt_text || "No alternative text"}</p>
          <p>{row.color_variant || "All colorways"}</p>
          <div className={styles.controls}>
            <button type="button" disabled={busy || index === 0} aria-label={`Move asset ${index + 1} up`} onClick={() => void reorder(index, index - 1)}><ArrowUp size={15} /></button>
            <button type="button" disabled={busy || index === rows.length - 1} aria-label={`Move asset ${index + 1} down`} onClick={() => void reorder(index, index + 1)}><ArrowDown size={15} /></button>
            <span draggable={!busy} onDragStart={(event) => { setDragId(row.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", row.id); }} onDragEnd={() => setDragId(null)} className={styles.grip} aria-hidden="true">Drag</span>
            <button type="button" disabled={busy || row.is_primary} onClick={() => void update({ action: "primary", id: row.id })}>Set primary</button>
            <button type="button" disabled={busy} onClick={() => setPanel({ kind: "edit", row })}>Edit</button>
            <button type="button" disabled={busy} onClick={() => setPanel({ kind: "delete", row })}>Remove</button>
          </div>
        </li>
      ))}</ol>}
      <datalist id={colors}>{colorways.map((color) => <option key={color} value={color} />)}</datalist>
      <dialog ref={dialog} aria-labelledby={dialogHeading} className={`${styles.dialog} ${glassHostClass}`} data-gp-glass="panel" onClose={() => setPanel(null)} onCancel={(event) => { if (busy) event.preventDefault(); }}>
        <LiquidMaterial show={Boolean(panel)} radius={14} />
        {panel && <form onSubmit={(event) => void submit(event)}>
          <header className={styles.heading}>
            <h3 id={dialogHeading}>{panel.kind === "register" ? "Add published asset" : panel.kind === "edit" ? "Edit media details" : "Remove asset?"}</h3>
            <button type="button" aria-label="Close" disabled={busy} onClick={() => dialog.current?.close()}><X size={18} /></button>
          </header>
          {panel.kind === "delete" ? <p>This removes the gallery entry but keeps the underlying file in storage.</p>
            : <>
              {panel.kind === "register" && <>
                <label>Published R2 URL<input name="url" type="url" maxLength={2048} required /></label>
                <label>Media type<select name="type"><option value="image">Image</option><option value="video">Video</option><option value="gif">GIF</option></select></label>
              </>}
              <label>Alternative text<input name="alt" maxLength={500} defaultValue={panel.kind === "edit" ? panel.row.alt_text ?? "" : ""} /></label>
              <label>Colorway<input name="color" list={colors} maxLength={100} defaultValue={panel.kind === "edit" ? panel.row.color_variant ?? "" : ""} /></label>
              <label>Published poster URL for video<input name="poster" type="url" maxLength={2048} defaultValue={panel.kind === "edit" ? panel.row.thumbnail_url ?? "" : ""} /></label>
            </>}
          <footer><button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button><button type="submit" disabled={busy}>{busy ? "Working…" : panel.kind === "delete" ? "Remove asset" : "Save asset"}</button></footer>
        </form>}
      </dialog>
    </section>
  );
}
