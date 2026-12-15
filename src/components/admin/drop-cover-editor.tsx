"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CampaignCover } from "@/components/storefront/campaign-cover";
import { Dialog } from "@/components/ui/interactive";
import { isValidCampaignMedia, type CampaignCover as Cover } from "@/schemas/campaign-cover";
import { CatalogCreateAssetField } from "./catalog-create-asset";
import { uploadDropCover } from "./drop-cover-upload";

type Draft = { id: string; url: string; media_type: Cover["media_type"] };

export function DropCoverEditor({ id, name, existing, publicMediaBase }: {
  id: string; name: string; existing: Cover | null; publicMediaBase?: string;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(existing);
  const [cover, setCover] = useState(existing);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [draftId, setDraftId] = useState("");
  const [brokenUrl, setBrokenUrl] = useState("");
  const draft = drafts?.find((asset) => asset.id === draftId);
  const trusted = cover && isValidCampaignMedia(cover.media_url, "drops", id, publicMediaBase);
  const hasChanges = Boolean(saved && cover && (saved.focal_x !== cover.focal_x || saved.focal_y !== cover.focal_y
    || saved.alt_text !== cover.alt_text));

  function patch(values: Partial<Cover>) {
    setCover((current) => current && { ...current, ...values });
    setError("");
  }

  async function run(label: string, operation: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    setError("");
    try { await operation(); }
    catch (cause) {
      const reason = cause instanceof Error ? cause.message : "Could not update the drop cover.";
      setError(reason);
      toast.error(reason);
    } finally { setBusy(""); }
  }

  async function attach(source: File | { draftId: string }) {
    const result = await uploadDropCover(id, source, cover?.focal_x, cover?.focal_y);
    setCover(result.cover);
    setSaved(result.cover);
    setFile(null);
    setReplacing(false);
    setDraftId("");
    if (result.message.includes("activity log")) toast.warning(result.message);
    else toast.success(result.message);
    router.refresh();
  }

  async function loadDrafts() {
    const response = await fetch(`/api/admin/campaign-cover/draft?${new URLSearchParams({ kind: "drops", id })}`);
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.success !== true || !Array.isArray(result.data)) {
      throw new Error(result?.message ?? "Could not load saved uploads.");
    }
    setDrafts(result.data);
    setDraftId("");
  }

  async function save(next: Cover | null) {
    const response = await fetch("/api/admin/campaign-cover", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "drops", id, cover: next }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.success !== true) throw new Error(result?.message ?? "Could not save the cover.");
    setSaved(next);
    setCover(next);
    setRemoving(false);
    if (result.message.includes("activity log")) toast.warning(result.message);
    else toast.success(next ? "Crop and cover details saved." : "Drop cover removed.");
    router.refresh();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cover && trusted && hasChanges) void run("Saving changes…", () => save(cover));
  }

  return (
    <form className="content-card sign-in-form" onSubmit={submit} aria-busy={Boolean(busy)}>
      <h2>Cover for {name}</h2>
      <p>{saved ? "Cover attached. You can change the crop without uploading again." : "No cover is attached to this drop yet."}</p>
      <p>Cover changes don’t change the drop’s release time or publishing status.</p>
      <fieldset disabled={Boolean(busy)}>
        {cover && <>
          {trusted ? <>
            <CampaignCover cover={cover} onMediaError={() => setBrokenUrl(cover.media_url)} />
            {brokenUrl === cover.media_url && <p role="status">The cover is attached, but its file couldn’t load. Try a saved upload or replace the cover.</p>}
            <label>Media description <small>Optional</small><input value={cover.alt_text ?? ""} maxLength={240}
              onChange={(event) => patch({ alt_text: event.target.value || null })} /></label>
            <fieldset>
              <legend>Adjust visible crop</legend>
              <label>Horizontal crop ({cover.focal_x}%)<input type="range" min="0" max="100" value={cover.focal_x}
                onChange={(event) => patch({ focal_x: event.target.valueAsNumber })} /></label>
              <label>Vertical crop ({cover.focal_y}%)<input type="range" min="0" max="100" value={cover.focal_y}
                onChange={(event) => patch({ focal_y: event.target.valueAsNumber })} /></label>
              <button type="button" className="outline-button" onClick={() => patch({ focal_x: 50, focal_y: 50 })}>Center crop</button>
            </fieldset>
            <button type="submit" className="primary-link" disabled={!hasChanges}>Save cover changes</button>
          </> : <p role="status">The old cover isn’t available for preview. You can replace it below.</p>}
          <div className="form-actions">
            <button type="button" className="outline-button" aria-expanded={replacing} aria-controls="drop-cover-file"
              onClick={() => { if (replacing) setFile(null); setReplacing(!replacing); }}>{replacing ? "Cancel replacement" : "Replace cover"}</button>
            <button type="button" className="outline-button" onClick={() => setRemoving(true)}>Remove cover</button>
          </div>
        </>}
        <div id="drop-cover-file" hidden={Boolean(cover && !replacing)}>
          {(!cover || replacing) && <fieldset>
            <legend>{cover ? "Choose a replacement" : "Add a cover"}</legend>
            <p>JPG, PNG, WebP, GIF, MP4 or WebM, up to 5 MiB.</p>
            <CatalogCreateAssetField file={file} onChange={setFile} editing />
            <button type="button" className="primary-link" disabled={!file}
              onClick={() => { if (file) void run("Uploading cover…", () => attach(file)); }}>Upload and save cover</button>
          </fieldset>}
        </div>
        <details onToggle={(event) => { if (event.currentTarget.open && drafts === null && !busy) void run("Loading saved uploads…", loadDrafts); }}>
          <summary>Use a previously uploaded file</summary>
          {drafts?.length === 0 && <p>No saved uploads for this drop.</p>}
          {drafts === null && !busy && <button type="button" className="outline-button" onClick={() => void run("Loading saved uploads…", loadDrafts)}>Load saved uploads</button>}
          {Boolean(drafts?.length) && <label>Saved uploads
            <select value={draftId} onChange={(event) => setDraftId(event.target.value)}>
              <option value="">Choose a saved upload</option>
              {drafts?.map((asset, index) => <option key={asset.id} value={asset.id}>Upload {index + 1} ({asset.media_type})</option>)}
            </select>
          </label>}
          {draft && <>
            <CampaignCover key={draft.id} cover={{ media_type: draft.media_type, media_url: draft.url, alt_text: null,
              focal_x: cover?.focal_x ?? 50, focal_y: cover?.focal_y ?? 50 }} />
            <button type="button" className="outline-button" onClick={() => void run("Saving cover…", () => attach({ draftId: draft.id }))}>Use this file as cover</button>
          </>}
        </details>
      </fieldset>
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
      <Dialog open={removing} onClose={() => setRemoving(false)} title="Remove this drop cover?">
        <p>The drop and its release time won’t change.</p>
        <div className="form-actions">
          <button type="button" className="outline-button" disabled={Boolean(busy)} onClick={() => setRemoving(false)}>Cancel</button>
          <button type="button" className="primary-link" disabled={Boolean(busy)} onClick={() => void run("Removing cover…", () => save(null))}>Remove cover</button>
        </div>
      </Dialog>
    </form>
  );
}
