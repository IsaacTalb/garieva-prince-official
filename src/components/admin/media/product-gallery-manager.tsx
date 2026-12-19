"use client";

/* eslint-disable @next/next/no-img-element -- Private uploads and object URLs must bypass the public image optimizer. */
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Film, Image as ImageIcon, Plus, X } from "lucide-react";
import { ProductUploadField } from "@/components/admin/catalog-create-asset";
import { publishProductDraft, runProductUploads, type ProductUpload } from "@/components/admin/catalog-create-asset-queue";
import { toast } from "sonner";
import { LiquidMaterial, glassHostClass } from "@/components/ui/liquid-material";
import { garmentView, garmentViews } from "@/lib/garment-view";
import type { ProductImage } from "@/lib/db/d1/product_images";
import styles from "./product-gallery-manager.module.css";

type PublishedAsset = { name: string; url: string; preview: string; attached: boolean; type: "image" | "gif" | "video" };

type Payload = { success: boolean; message: string; data: unknown };

type SavedUpload = { id: string; createdAt: string };
type Props = { productId: string; colorways: string[]; activeColorways: string[]; productActive: boolean; restorable: SavedUpload[] };

export function ProductGalleryManager({ productId, colorways, activeColorways, productActive, restorable }: Props) {
  const heading = useId();
  const dialogHeading = useId();
  const colorOptions = [...new Map(colorways.filter((color) => color.trim())
    .map((color) => [color.trim().toLowerCase(), color.trim()])).values()];
  const requiresColor = colorOptions.length > 1;
  const savedColor = (color: string | null) => colorOptions.find((name) => name.toLowerCase() === color?.trim().toLowerCase()) ?? "";
  const activeColors = new Set(activeColorways.map(name => name.toLowerCase()));
  const canPublishColor = (color: string | null) => color?.trim()
    ? activeColors.has(color.trim().toLowerCase()) : activeColors.size <= 1;
  const [restored, setRestored] = useState<string[]>([]);
  const [restoreColors, setRestoreColors] = useState<Record<string, string>>({});
  const [unavailable, setUnavailable] = useState<Record<string, boolean>>({});
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [uploadColor, setUploadColor] = useState(() => colorOptions.length === 1 ? colorOptions[0] : "");
  const [uploads, setUploads] = useState<ProductUpload[]>([]);
  const [publishSelected, setPublishSelected] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<ProductImage[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState<PublishedAsset[]>([]);
  const [missingReusePreviews, setMissingReusePreviews] = useState<Record<string, boolean>>({});
  const [publicationNote, setPublicationNote] = useState("");
  const [assetUrl, setAssetUrl] = useState("");
  const [assetType, setAssetType] = useState<PublishedAsset["type"]>("image");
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

  async function openPublished() {
    setAssetUrl("");
    setAssetType("image");
    setPublished([]);
    setMissingReusePreviews({});
    setPublicationNote("Looking for this product’s published files…");
    setPanel({ kind: "register" });
    try {
      const payload = await responsePayload(await fetch(`${api}?published=1`, { cache: "no-store" }));
      const { assets, truncated } = payload.data as { assets: PublishedAsset[]; truncated: boolean };
      setPublished(assets);
      setPublicationNote(truncated ? "Showing the first stored files for this product."
        : assets.some(asset => !asset.attached) ? "Choose an existing file to attach to this product."
          : assets.length ? "All of these files are already attached. Add new files under Photos & video." : "No existing files found. Use Upload to add your files.");
    } catch (cause) { setPublicationNote(cause instanceof Error ? cause.message : "Could not list existing files. Use Upload to add new files."); }
  }

  async function refresh() {
    try {
      const payload = await responsePayload(await fetch(api, { cache: "no-store" }));
      setRows(payload.data as ProductImage[]);
      setError("");
      setUnavailable({});
      setPreviewAttempt(value => value + 1);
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

  async function uploadBatch() {
    if (busy || (requiresColor && !savedColor(uploadColor))) return;
    setBusy(true);
    try {
      const publish = publishSelected && productActive && canPublishColor(uploadColor);
      const { failed, needsReview } = await runProductUploads(productId, uploads, publish,
        (key, status, message) => setUploads((entries) => entries.map((entry) =>
          entry.key === key ? { ...entry, status, message } : entry)), savedColor(uploadColor));
      await refresh();
      if (!failed && !needsReview) toast.success(publish ? "Media uploaded and attached to the storefront." : "Files saved as private drafts.");
      else toast.error("Some files weren’t attached. Check the message beside each file.");
    } finally { setBusy(false); }
  }

  const privateRows = rows?.filter((row) => row.url.startsWith("/api/admin/")) ?? [];
  const publicRows = rows?.filter((row) => !row.url.startsWith("/api/admin/")) ?? [];
  const publishableDrafts = privateRows.filter((row) => canPublishColor(row.color_variant));
  const recoverable = restorable.filter(row => !restored.includes(row.id) && !rows?.some(image => image.id === row.id));
  const publishUpload = publishSelected && productActive && canPublishColor(uploadColor);

  async function restoreDraft(id: string) {
    const color = restoreColors[id] ?? (colorOptions.length === 1 ? colorOptions[0] : "");
    if (requiresColor && !color) return;
    if (await update({ action: "restore_draft", id, color_variant: color || null })) {
      setRestored(ids => [...ids, id]);
    }
  }

  async function publishExistingDrafts() {
    if (busy || !publishableDrafts.length) return;
    setBusy(true);
    let count = 0;
    try {
      for (const [index, row] of publishableDrafts.entries()) {
        try {
          await publishProductDraft(productId, row.id);
          count++;
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : "Publication failed.";
          toast.error(`Draft ${index + 1}: ${message}`);
        }
      }
      const failed = publishableDrafts.length - count;
      if (failed) toast.warning(`${count} published; ${failed} not published. Review the remaining private drafts.`);
      else toast.success(`${count} ${count === 1 ? "file is" : "files are"} ready for the storefront.`);
      await refresh();
    } finally {
      setBusy(false);
    }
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
      garment_view: fields.get("view") ?? undefined,
      alt_text: String(fields.get("alt") ?? "").trim() || null,
      color_variant: String(fields.get("color") ?? "").trim() || null,
    };
    const done = await update(panel.kind === "register" ? {
      action: "register", url: assetUrl, media_type: assetType, ...metadata,
    } : panel.kind === "edit" ? { action: "metadata", id: panel.row.id, ...metadata }
      : { action: "delete", id: panel.row.id });
    if (done) dialog.current?.close();
  }

  return (
    <section className={styles.manager} id="product-gallery" aria-labelledby={heading} aria-busy={busy}>
      <header className={styles.heading}>
        <div>
          <h2 id={heading}>Photos &amp; video</h2>
        </div>
        <button type="button" disabled={busy || !rows} onClick={() => void openPublished()}><Plus size={16} aria-hidden="true" /> Reuse a file</button>
      </header>
      {error && <div role="alert" className={styles.feedback}><p>{error}</p><button type="button" onClick={() => void refresh()}>Retry</button></div>}
      {!error && rows === null && <p role="status">Loading gallery assets…</p>}
      {rows && !error && (
        <div className={styles.publication} aria-label="Gallery visibility">
          <p role="status"><strong>{publicRows.length} published</strong> · {privateRows.length} private {privateRows.length === 1 ? "draft" : "drafts"}</p>
          {!productActive && <p>This product is hidden from the shop. Saved files can still be viewed here. Make the product visible before publishing drafts.</p>}
          {privateRows.length > 0 && productActive && publishableDrafts.length < privateRows.length &&
            <p>Some drafts need a visible colorway. Edit their color here, or enable a size under Colors &amp; sizes.</p>}
          {publishableDrafts.length > 0 && productActive && <>
            <p>Publish existing drafts without uploading them again.</p>
            <button type="button" className={styles.publishExisting} disabled={busy || !productActive} onClick={() => void publishExistingDrafts()}>
              {busy ? "Working…" : `Publish ${publishableDrafts.length} ${publishableDrafts.length === 1 ? "draft" : "drafts"}`}
            </button>
          </>}
        </div>
      )}
      {recoverable.length > 0 && <div className={styles.publication}>
        <h3>Saved uploads not yet in this gallery</h3>
        <p>Restore these older private uploads without selecting a file again. They stay private.</p>
        {recoverable.map((row, index) => <div key={row.id} className={styles.controls}>
          <span>Saved photo {index + 1} · {row.createdAt.slice(0, 10)}</span>
          {requiresColor && <select aria-label={`Color for saved photo ${index + 1}`} value={restoreColors[row.id] ?? ""}
            disabled={busy} onChange={event => setRestoreColors(colors => ({ ...colors, [row.id]: event.target.value }))}>
            <option value="">Choose a colorway</option>
            {colorOptions.map(color => <option key={color}>{color}</option>)}
          </select>}
          <button type="button" disabled={busy || !rows || (requiresColor && !restoreColors[row.id])}
            onClick={() => void restoreDraft(row.id)}>Restore to gallery</button>
        </div>)}
      </div>}
      <details className={styles.uploadPanel} open={rows?.length === 0 && recoverable.length === 0 || undefined}>
        <summary>Add photos or video</summary>
      {colorOptions.length > 0 && <label>
        Upload color
        <select value={savedColor(uploadColor)} disabled={busy || !rows} required={requiresColor}
          onChange={(event) => setUploadColor(event.currentTarget.value)}>
          <option value="">{requiresColor ? "Choose a colorway" : "No color assignment"}</option>
          {colorOptions.map((color) => <option key={color}>{color}</option>)}
        </select>
      </label>}
      {requiresColor && <p>All selected files will appear under this color only.</p>}
      <ProductUploadField entries={uploads} onChange={setUploads} disabled={busy || !rows} />
      {productActive && uploadColor && !canPublishColor(uploadColor) && <p>This color has no visible sizes. Its uploads are saved as drafts.</p>}
      <label>
        <input type="checkbox" checked={publishUpload} disabled={busy || !rows || !productActive || !canPublishColor(uploadColor)}
          onChange={(event) => setPublishSelected(event.currentTarget.checked)} /> Show these files on the storefront
      </label>
      <div className={styles.controls}>
        <button type="button" disabled={busy || !rows || (requiresColor && !savedColor(uploadColor)) || !uploads.some(({ status }) => status === "queued" || status === "failed")}
          onClick={() => void uploadBatch()}>{publishUpload ? "Upload to storefront" : "Upload private drafts"}</button>
        {uploads.length > 0 && <button type="button" disabled={busy}
          onClick={() => setUploads((entries) => entries.filter(({ status }) => status === "queued" || status === "failed"))}>Clear processed files</button>}
      </div>
      </details>
      {rows?.some((row) => row.is_primary && row.url.startsWith("/api/admin/")) && <p className={styles.feedback}>Your primary asset is private. Choose a published asset as primary to set the storefront cover.</p>}
      {rows?.length === 0 && !error && recoverable.length === 0 && <p className={styles.feedback}>No saved gallery files for this product.</p>}
      {rows?.some((row) => row.media_type === "image") && <p>Set Front and Back once per color. Switch a photo to Detail before replacing its view.</p>}
      {!!rows?.length && <ol className={styles.list}>{rows.map((row, index) => (
        <li key={row.id} className={styles.card}
          onDragOver={(event) => { if (dragId && dragId !== row.id) event.preventDefault(); }}
          onDrop={(event) => {
            if (!dragId) return;
            event.preventDefault(); setDragId(null);
            void reorder(rows.findIndex((candidate) => candidate.id === dragId), index);
          }}
        >
          <div className={styles.preview} key={`${row.id}:${row.url}:${previewAttempt}`}>
            {unavailable[row.id] ? <span role="status">Preview unavailable. The gallery entry is still saved.</span> :
              row.media_type === "video" && !row.thumbnail_url
                ? <video src={row.url.startsWith("/media/product-assets/") ? `${api}/${row.id}/file` : row.url} controls preload="metadata"
                  onError={() => setUnavailable(current => ({ ...current, [row.id]: true }))}
                  aria-label={row.alt_text ?? "Product video preview"} />
                : <img src={row.media_type === "video" && row.thumbnail_url ? (row.thumbnail_url.startsWith("/media/product-assets/") ? `${api}/${row.id}/file?poster=1` : row.thumbnail_url)
                  : row.url.startsWith("/media/product-assets/") ? `${api}/${row.id}/file` : row.url}
                  alt={row.alt_text ?? `Product ${row.media_type} preview`} loading="lazy"
                  onError={() => setUnavailable(current => ({ ...current, [row.id]: true }))} />}
          </div>
          {unavailable[row.id] && <button type="button" onClick={() => void refresh()}>Retry previews</button>}
          <div className={styles.meta}>
            <span>{row.media_type === "video" ? <Film size={14} aria-hidden="true" /> : <ImageIcon size={14} aria-hidden="true" />} {row.media_type}</span>
            <span>{row.url.startsWith("/api/admin/") ? "Private draft" : "Published asset"}</span>
            {row.is_primary && <span>{row.url.startsWith("/api/admin/") ? "Primary preview" : "Primary"}</span>}
          </div>
          <p title={row.alt_text ?? undefined}>{row.alt_text || "No alternative text"}</p>
          <p>{savedColor(row.color_variant) || (requiresColor ? "Unassigned · hidden from color galleries" : row.color_variant || "No color assignment")}</p>
          {requiresColor && !savedColor(row.color_variant) && <label>
            Assign colorway
            <select aria-label={`Assign colorway to asset ${index + 1}`} value="" disabled={busy}
              onChange={(event) => { if (event.currentTarget.value) void update({ action: "metadata", id: row.id, color_variant: event.currentTarget.value }); }}>
              <option value="">Choose a colorway</option>
              {colorOptions.map((color) => <option key={color}>{color}</option>)}
            </select>
          </label>}
          {row.media_type === "image" && (
            <div role="group" className={styles.viewPicker} aria-label={`Photo ${index + 1} view, ${row.color_variant ?? "no color"}`}>
              {garmentViews.map((view) => (
                <button key={view} type="button" disabled={busy || (requiresColor && !savedColor(row.color_variant))}
                  aria-pressed={(garmentView(row) ?? "detail") === view}
                  onClick={() => void update({ action: "metadata", id: row.id, garment_view: view })}>
                  {view === "front" ? "Front" : view === "back" ? "Back" : "Detail"}
                </button>
              ))}
            </div>
          )}
          <div className={styles.controls}>
            <button type="button" disabled={busy || index === 0} aria-label={`Move asset ${index + 1} up`} onClick={() => void reorder(index, index - 1)}><ArrowUp size={15} /></button>
            <button type="button" disabled={busy || index === rows.length - 1} aria-label={`Move asset ${index + 1} down`} onClick={() => void reorder(index, index + 1)}><ArrowDown size={15} /></button>
            <span draggable={!busy} onDragStart={(event) => { setDragId(row.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", row.id); }} onDragEnd={() => setDragId(null)} className={styles.grip} aria-hidden="true">Drag</span>
            {row.url.startsWith("/api/admin/") &&
              <button type="button" disabled={busy || !productActive || !canPublishColor(row.color_variant)} onClick={() => void update({ action: "publish_draft", id: row.id })}>Publish to storefront</button>}
            <button type="button" disabled={busy || row.is_primary} onClick={() => void update({ action: "primary", id: row.id })}>Set primary</button>
            <button type="button" disabled={busy} onClick={() => setPanel({ kind: "edit", row })}>Edit</button>
            <button type="button" disabled={busy} onClick={() => setPanel({ kind: "delete", row })}>Remove</button>
          </div>
        </li>
      ))}</ol>}
      <dialog ref={dialog} aria-labelledby={dialogHeading} className={`${styles.dialog} ${glassHostClass}`} data-gp-glass="panel" onClose={() => setPanel(null)} onCancel={(event) => { if (busy) event.preventDefault(); }}>
        <LiquidMaterial show={Boolean(panel)} radius={14} />
        {panel && <form onSubmit={(event) => void submit(event)}>
          <header className={styles.heading}>
            <h3 id={dialogHeading}>{panel.kind === "register" ? "Reuse a file" : panel.kind === "edit" ? "Edit media details" : "Remove asset?"}</h3>
            <button type="button" aria-label="Close" disabled={busy} onClick={() => dialog.current?.close()}><X size={18} /></button>
          </header>
          {panel.kind === "delete" ? <p>This removes the gallery entry but keeps the underlying file in storage.</p>
            : <>
              {panel.kind === "register" && <>
                <p role="status">{publicationNote}</p>
                {published.length > 0 && <fieldset className={styles.reusePicker}>
                  <legend>Published files</legend>
                  <div className={styles.reuseGrid}>
                    {published.map(({ name, url, preview, type, attached }, index) => (
                      <label key={url} className={styles.reuseOption}>
                        <input type="radio" name="published-file" value={url} checked={assetUrl === url} disabled={busy || attached}
                          aria-label={`Select ${type} ${index + 1}: ${name}`}
                          onChange={() => { setAssetUrl(url); setAssetType(type); }} />
                        <div className={styles.preview}>
                          {missingReusePreviews[url] ? <span>Preview unavailable</span> : type === "video" ? <>
                            {assetUrl === url ? <video src={preview} controls preload="metadata" aria-label={`Video ${index + 1} preview`}
                              onError={() => setMissingReusePreviews(current => ({ ...current, [url]: true }))} />
                              : <Film aria-label="Video" />}
                          </> : <img src={preview} loading="lazy" alt=""
                            onError={() => setMissingReusePreviews(current => ({ ...current, [url]: true }))} />}
                        </div>
                        <span title={name}>{type === "gif" ? "GIF" : type === "video" ? "Video" : "Photo"} {index + 1}{attached && <small> · Attached</small>}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>}
              </>}
              {(panel.kind === "edit" ? panel.row.media_type : assetType) === "image" && <label>Photo view
                <select name="view" defaultValue={panel.kind === "edit" ? garmentView(panel.row) ?? "detail" : "detail"}>
                  <option value="front">Front</option>
                  <option value="back">Back</option>
                  <option value="detail">Detail</option>
                </select>
              </label>}
              <label>Alternative text<input name="alt" maxLength={500} defaultValue={panel.kind === "edit" ? panel.row.alt_text ?? "" : ""} aria-describedby="product-gallery-alt-hint" /><small id="product-gallery-alt-hint">Describe the garment, color and visible features. The view is saved separately.</small></label>
              {colorOptions.length > 0 && <label>Colorway
                <select name="color" required={requiresColor}
                  defaultValue={panel.kind === "edit" ? savedColor(panel.row.color_variant) : ""}>
                  <option value="">{requiresColor ? "Choose a colorway" : "No color assignment"}</option>
                  {colorOptions.map((color) => <option key={color}>{color}</option>)}
                </select>
              </label>}
            </>}
          <footer><button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button><button type="submit" disabled={busy || (panel.kind === "register" && !assetUrl)}>{busy ? "Working…" : panel.kind === "delete" ? "Remove asset" : panel.kind === "register" ? "Attach selected file" : "Save asset"}</button></footer>
        </form>}
      </dialog>
    </section>
  );
}
