"use client";

import { uploadSiteMedia } from "./upload-site-media";

import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { LiquidMaterial, glassHostClass } from "@/components/ui/liquid-material";
import styles from "./homepage-content-editor.module.css";
import type { HomepageContent } from "@/lib/db/d1/homepage_content";
import {
  createHomepageContentSchema,
  type HomepageContentMediaType,
  type HomepageContentSection,
  type HomepageContentTheme,
} from "@/schemas/homepage-content";

const sections: { value: HomepageContentSection; label: string }[] = [
  { value: "hero", label: "Hero slides" },
  { value: "announcement_bar", label: "Announcement bar" },
  { value: "promo_banner", label: "Promo banners" },
];

type Draft = {
  id?: string;
  section: HomepageContentSection;
  headline: string;
  subheadline: string;
  media_type: HomepageContentMediaType | "";
  media_url: string;
  text_alignment: "left" | "center" | "right";
  background_color: string;
  text_color: string;
  cta_label: string;
  cta_href: string;
  theme: HomepageContentTheme;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
  sort_order: number;
};

function localDateTime(value: string | null): string {
  if (!value) return "";
  const utc = /^\d{4}-\d{2}-\d{2} /.test(value) ? value.replace(" ", "T") + "Z" : value;
  const date = new Date(utc);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 23);
}

function asIsoDate(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error("Enter a valid local date and time.");
  if (!localDateTime(date.toISOString()).startsWith(value)) {
    throw new Error("That local time does not exist. Choose a different time.");
  }
  return date.toISOString();
}

function newDraft(section: HomepageContentSection, sortOrder: number): Draft {
  return {
    section, sort_order: sortOrder, headline: "", subheadline: "", media_type: "", media_url: "",
    cta_label: "", cta_href: "", starts_at: "", ends_at: "", theme: "dark", is_active: true, text_alignment: "center", background_color: "", text_color: "",
  };
}

function toDraft(row: HomepageContent): Draft {
  return {
    id: row.id, section: row.section, headline: row.headline ?? "", subheadline: row.subheadline ?? "",
    media_type: row.media_type ?? "", media_url: row.media_url ?? "", cta_label: row.cta_label ?? "",
    cta_href: row.cta_href ?? "", theme: row.theme, starts_at: localDateTime(row.starts_at),
    text_alignment: row.text_alignment ?? "center", background_color: row.background_color ?? "", text_color: row.text_color ?? "",
    ends_at: localDateTime(row.ends_at), is_active: row.is_active, sort_order: row.sort_order,
  };
}

function sortedSection(rows: HomepageContent[], section: HomepageContentSection) {
  return rows.filter((row) => row.section === section).sort((a, b) =>
    a.sort_order - b.sort_order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

async function mutate<T>(method: string, body: unknown): Promise<{ success: boolean; message: string; data: T }> {
  const response = await fetch("/api/admin/homepage-content", {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!result?.success || !response.ok) {
    throw new Error(result?.message ?? result?.error ?? "The change could not be saved. Try again.");
  }
  return result;
}

export function HomepageContentEditor({ initialContent }: { initialContent: HomepageContent[] }) {
  const [rows, setRows] = useState(initialContent);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<
    { kind: "delete" | "deactivate"; row: HomepageContent; fromEditor?: boolean } | null
  >(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const editorRef = useRef<HTMLHeadingElement>(null);
  const requestInFlight = useRef(false);

  async function perform(task: () => Promise<void>) {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "The change could not be saved.";
      setError(message);
      toast.error(message);
    } finally {
      requestInFlight.current = false;
      setBusy(false);
    }
  }

  function upsert(row: HomepageContent) {
    setRows((previous) => [...previous.filter((item) => item.id !== row.id), row]);
  }

  function setField<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => current ? { ...current, [key]: value } : current);
  }

  function openEditor(value: Draft) {
    setError("");
    setMediaFile(null);
    setDraft(value);
    requestAnimationFrame(() => editorRef.current?.focus());
  }

  function showConfirmation(value: NonNullable<typeof pending>) {
    setPending(value);
    dialogRef.current?.showModal();
  }

  function dismissConfirmation() {
    dialogRef.current?.close();
    setPending(null);
  }

  async function saveDraft(value: Draft) {
    const { id, starts_at, ends_at, ...fields } = value;
    const result = createHomepageContentSchema.safeParse({
      ...fields,
      headline: fields.headline.trim() || null,
      subheadline: fields.subheadline.trim() || null,
      media_type: fields.media_type || null,
      media_url: fields.media_type ? (mediaFile ? "/pending-upload" : fields.media_url.trim() || null) : null,
      background_color: fields.background_color || null,
      text_color: fields.text_color || null,
      cta_label: fields.cta_label.trim() || null,
      cta_href: fields.cta_href.trim() || null,
      starts_at: asIsoDate(starts_at),
      ends_at: asIsoDate(ends_at),
    });
    if (!result.success) {
      const issue = result.error.issues[0];
      throw new Error(issue?.path.length ? `${issue.path.join(".")}: ${issue.message}` : "Review the content fields.");
    }
    if (result.data.media_type && !result.data.media_url) throw new Error("Select a file for the selected media type.");
    if (Boolean(result.data.cta_label) !== Boolean(result.data.cta_href)) throw new Error("Enter both a CTA label and destination, or leave both empty.");
    if (mediaFile && result.data.media_type) {
      try {
        const { url } = await uploadSiteMedia(mediaFile, result.data.media_type);
        result.data.media_url = url;
        setDraft((current) => current ? { ...current, media_url: url } : current);
        setMediaFile(null);
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "The upload failed.";
        throw new Error(`${message} No homepage changes were saved.`);
      }
    }
    const response = await mutate<HomepageContent>(id ? "PATCH" : "POST", id ? { id, values: result.data } : result.data);
    upsert(response.data);
    setDraft(null);
    setMediaFile(null);
    toast.success(response.message);
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const previous = rows.find((row) => row.id === draft.id);
    if (previous?.is_active && !draft.is_active) {
      showConfirmation({ kind: "deactivate", row: previous, fromEditor: true });
      return;
    }
    void perform(() => saveDraft(draft));
  }

  function runConfirmation() {
    if (!pending) return;
    const choice = pending;
    dismissConfirmation();
    void perform(async () => {
      if (choice.fromEditor && draft) return saveDraft(draft);
      if (choice.kind === "delete") {
        const response = await mutate<null>("DELETE", { id: choice.row.id });
        setRows((previous) => previous.filter((row) => row.id !== choice.row.id));
        if (draft?.id === choice.row.id) setDraft(null);
        toast.success(response.message);
        return;
      }
      const response = await mutate<HomepageContent>("PATCH", { id: choice.row.id, values: { is_active: false } });
      upsert(response.data);
      if (draft?.id === choice.row.id) setDraft((previous) => previous ? { ...previous, is_active: false } : previous);
      toast.success(response.message);
    });
  }

  function move(section: HomepageContentSection, id: string, targetIndex: number) {
    const items = sortedSection(rows, section);
    const from = items.findIndex((row) => row.id === id);
    if (from < 0 || targetIndex < 0 || targetIndex >= items.length || targetIndex === from) return;
    const ids = items.map((row) => row.id);
    ids.splice(from, 1);
    ids.splice(targetIndex, 0, id);
    void perform(async () => {
      const response = await mutate<HomepageContent[]>("PUT", { section, ids });
      setRows((previous) => [...previous.filter((row) => row.section !== section), ...response.data]);
      if (draft?.section === section) {
        const updated = response.data.find((row) => row.id === draft.id);
        if (updated) setDraft((previous) => previous ? { ...previous, sort_order: updated.sort_order } : previous);
      }
      toast.success(response.message);
    });
  }

  return (
    <div className={styles.workspace}>
      {busy && <p role="status" aria-live="polite">Saving changes…</p>}
      {error && <p className="form-message" role="alert">{error}</p>}
      {draft && (
        <form className="content-card sign-in-form" onSubmit={save}>
          <fieldset className={styles.fieldset} disabled={busy}>
            <legend><span tabIndex={-1} ref={editorRef}>{draft.id ? "Edit content block" : "New content block"}</span></legend>
            <label>Section
              <select value={draft.section} onChange={(event) => setField("section", event.target.value as HomepageContentSection)}>
                {sections.map((section) => <option key={section.value} value={section.value}>{section.label}</option>)}
              </select>
            </label>
            <label>Headline<input maxLength={200} value={draft.headline} onChange={(event) => setField("headline", event.target.value)} /></label>
            <label>Subheadline<textarea maxLength={500} value={draft.subheadline} onChange={(event) => setField("subheadline", event.target.value)} /></label>
            <label>Media type
              <select value={draft.media_type} onChange={(event) => {
                const next = event.target.value as Draft["media_type"];
                setMediaFile(null);
                const original = rows.find((row) => row.id === draft.id);
                setDraft((value) => value ? { ...value, media_type: next,
                  media_url: next && next === original?.media_type ? original.media_url ?? "" : "",
                } : value);
              }}>
                <option value="">No media</option><option value="image">Image</option><option value="video">Video</option><option value="gif">GIF</option>
              </select>
            </label>
            {draft.media_type && (
              <>
                <label>Upload {draft.media_type === "gif" ? "GIF" : draft.media_type}
                  <input key={draft.media_type} type="file" accept={draft.media_type === "gif" ? "image/gif" : draft.media_type === "video" ? "video/mp4,video/webm" : "image/jpeg,image/png,image/webp"}
                    onChange={(event) => setMediaFile(event.currentTarget.files?.[0] ?? null)} />
                </label>
                <p className="form-hint">{mediaFile ? `${mediaFile.name} will upload when you save.` : draft.media_url ? "The selected media will be kept unless you replace it or select No media." : "Files up to 5 MiB upload when you save."}</p>
              </>
            )}
            <label>Text alignment
              <select value={draft.text_alignment} onChange={(event) => setField("text_alignment", event.target.value as Draft["text_alignment"])}>
                <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
              </select>
            </label>
            {(["background_color", "text_color"] as const).map((field) => (
              <div key={field}>
                <label>{field === "background_color" ? "Background color" : "Text color"}
                  <input type="color" value={draft[field] || (field === "background_color" ? "#ffffff" : "#111111")}
                    onChange={(event) => setField(field, event.currentTarget.value)} />
                </label>
                <span className="form-hint">{draft[field] || "Theme default"}</span>
                <button className="outline-button" type="button" disabled={!draft[field]} onClick={() => setField(field, "")}>
                  Reset {field === "background_color" ? "background" : "text"} color
                </button>
              </div>
            ))}
            <label>CTA label<input maxLength={100} value={draft.cta_label} onChange={(event) => setField("cta_label", event.target.value)} /></label>
            <label>CTA destination<input maxLength={2048} placeholder="/shop or https://…" value={draft.cta_href} onChange={(event) => setField("cta_href", event.target.value)} /></label>
            <label>Overlay theme
              <select value={draft.theme} onChange={(event) => setField("theme", event.target.value as HomepageContentTheme)}>
                <option value="light">Light</option><option value="dark">Dark</option>
              </select>
            </label>
            <p className="form-hint">Schedule uses your browser’s local timezone and is stored in UTC. Leave a date blank for no limit.</p>
            <label>Starts at (local time)<input type="datetime-local" step="0.001" value={draft.starts_at} onChange={(event) => setField("starts_at", event.target.value)} /></label>
            <label>Ends at (local time)<input type="datetime-local" step="0.001" value={draft.ends_at} onChange={(event) => setField("ends_at", event.target.value)} /></label>
            <label>Sort order<input type="number" step={1} required value={Number.isNaN(draft.sort_order) ? "" : draft.sort_order} onChange={(event) => setField("sort_order", event.target.valueAsNumber)} /></label>
            <label><input type="checkbox" checked={draft.is_active} onChange={(event) => setField("is_active", event.target.checked)} /> Publish on the storefront</label>
            <p className="form-hint">Published blocks appear automatically during their scheduled dates.</p>
          </fieldset>
          <div className="form-actions">
            <button className="primary-link" type="submit" disabled={busy}>Save content</button>
            <button className="outline-button" type="button" disabled={busy} onClick={() => { setDraft(null); setError(""); }}>Cancel</button>
          </div>
        </form>
      )}
      {sections.map(({ value, label }) => {
        const items = sortedSection(rows, value);
        return (
          <section className="content-card" key={value} aria-labelledby={`homepage-${value}`}>
            <div className="admin-settings-heading">
              <h2 id={`homepage-${value}`}>{label}</h2>
              <button className="outline-button" type="button" disabled={busy} onClick={() => openEditor(newDraft(value, items.length ? Math.max(...items.map((item) => item.sort_order)) + 1 : 0))}>Add block</button>
            </div>
            {!items.length ? <p>No blocks yet.</p> : (
              <ol className={styles.list}>
                {items.map((row, index) => (
                  <li key={row.id}
                    onDragOver={(event) => { if (dragId && !busy && items.some((item) => item.id === dragId)) event.preventDefault(); }}
                    onDrop={(event) => { event.preventDefault(); if (dragId) move(value, dragId, index); setDragId(null); }}>
                    <p><strong>{row.headline || row.subheadline || "Untitled block"}</strong> · {row.media_type ?? "Text only"} · {row.is_active ? "Active" : "Inactive"}</p>
                    <div className="form-actions">
                      <span draggable={!busy} title="Drag to reorder" aria-hidden="true" className={styles.handle}
                        onDragStart={(event) => { event.dataTransfer.setData("text/plain", row.id); event.dataTransfer.effectAllowed = "move"; setDragId(row.id); }}
                        onDragEnd={() => setDragId(null)}>⠿</span>
                      <button className="outline-button" type="button" disabled={busy || index === 0} onClick={() => move(value, row.id, index - 1)}>Move up</button>
                      <button className="outline-button" type="button" disabled={busy || index === items.length - 1} onClick={() => move(value, row.id, index + 1)}>Move down</button>
                      <button className="outline-button" type="button" disabled={busy} onClick={() => openEditor(toDraft(row))}>Edit</button>
                      {row.is_active && <button className="outline-button" type="button" disabled={busy} onClick={() => showConfirmation({ kind: "deactivate", row })}>Deactivate</button>}
                      <button className="outline-button" type="button" disabled={busy} onClick={() => showConfirmation({ kind: "delete", row })}>Delete</button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        );
      })}
      <dialog ref={dialogRef} className={`content-card ${styles.confirmation} ${glassHostClass}`} data-gp-glass="panel" aria-labelledby="homepage-content-confirm-title" aria-describedby="homepage-content-confirm-description" onClose={() => setPending(null)}>
        <LiquidMaterial show={pending !== null} radius={16} />
        <h2 id="homepage-content-confirm-title">{pending?.kind === "delete" ? "Delete content block?" : "Deactivate content block?"}</h2>
        <p id="homepage-content-confirm-description">{pending?.kind === "delete" ? "This permanently removes the block." : "This hides the block from the storefront without deleting it."}</p>
        <div className="form-actions">
          <button type="button" className="outline-button" autoFocus onClick={dismissConfirmation}>Cancel</button>
          <button type="button" className="primary-link" onClick={runConfirmation}>{pending?.kind === "delete" ? "Delete block" : "Deactivate block"}</button>
        </div>
      </dialog>
    </div>
  );
}
