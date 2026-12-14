"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { CampaignLibraryAsset } from "@/lib/r2/campaign-cover-library";
import { CampaignCover } from "@/components/storefront/campaign-cover";
import { campaignCoverSchema, isCampaignCoverOnPublicCdn, type CampaignCover as Cover, type CampaignKind } from "@/schemas/campaign-cover";

type DraftAsset = { id: string; url: string; media_type: Cover["media_type"] };

type Props = { kind: CampaignKind; id: string; name: string; existing: Cover | null; publicMediaBase?: string; library: CampaignLibraryAsset[] };
const reset: Cover = { media_type: "image", media_url: "", alt_text: null, focal_x: 50, focal_y: 50 };

export function CampaignCoverEditor({ kind, id, name, existing, publicMediaBase, library }: Props) {
  const router = useRouter();
  const [cover, setCover] = useState(existing ?? reset);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const [active, setActive] = useState(Boolean(existing));
  const [drafts, setDrafts] = useState<DraftAsset[]>([]);
  const [draft, setDraft] = useState<DraftAsset | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [confirmDraftDelete, setConfirmDraftDelete] = useState(false);
  const draftEndpoint = `/api/admin/campaign-cover/draft?${new URLSearchParams({ kind, id })}`;

  async function manageDraft(action: "upload" | "reload" | "delete") {
    if (action === "upload" && (!file || file.size > 5 * 1024 * 1024)) {
      setError("Choose a file no larger than 5 MiB.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = action === "upload" && file
        ? await fetch(draftEndpoint, { method: "POST", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file })
        : action === "delete" && draft ? await fetch(draft.url, { method: "DELETE" }) : await fetch(draftEndpoint);
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) throw new Error(result?.message ?? "The draft operation failed.");
      if (action === "upload") {
        setDraft(result.data);
        setDrafts((current) => [result.data, ...current]);
        setFile(null);
        toast.success(result.message);
      } else if (action === "delete" && draft) {
        setDrafts((current) => current.filter((item) => item.id !== draft.id));
        setDraft(null);
        setConfirmDraftDelete(false);
        toast.success(result.message);
      } else {
        setDrafts(result.data);
        setDraft(result.data[0] ?? null);
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "The draft operation failed.";
      setError(message);
      toast.error(message);
    } finally { setBusy(false); }
  }

  const preview = campaignCoverSchema.safeParse(cover);
  const trusted = preview.success && isCampaignCoverOnPublicCdn(preview.data.media_url, publicMediaBase);

  function patch(values: Partial<Cover>) {
    setCover((previous) => ({ ...previous, ...values }));
    setError("");
  }

  async function save(next: Cover | null) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/campaign-cover", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, id, cover: next }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) throw new Error(result?.message ?? "Could not save the cover.");
      setActive(Boolean(next));
      if (!next) setCover(reset);
      setRemoving(false);
      toast.success(result.message);
      router.refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not save the cover.";
      setError(message);
      toast.error(message);
    } finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview.success || !trusted) {
      setError("Use an unsigned HTTPS URL on the published media CDN and set valid crop values.");
      return;
    }
    void save(preview.data);
  }

  return (
    <form className="content-card sign-in-form" id="campaign-cover-editor" onSubmit={submit}>
      <h2>Cover for {name}</h2>
      <p>Pick a published asset from the public media library or paste its CDN URL. Only published assets can be attached as live covers.</p>
      {!publicMediaBase && <p role="status">The public media CDN is not configured. You can remove an existing cover, but saving new media is unavailable.</p>}
      <fieldset disabled={busy}>
        {library.length > 0 && <label>Published media library
          <select value={library.some((asset) => asset.url === cover.media_url) ? cover.media_url : ""} onChange={(event) => {
            const selected = library.find((asset) => asset.url === event.target.value);
            if (selected) patch({ media_type: selected.type, media_url: selected.url });
          }}>
            <option value="">Select a published cover</option>
            {library.map((asset) => <option key={asset.url} value={asset.url}>{asset.name}</option>)}
          </select>
        </label>}
        <label>Cover type<select value={cover.media_type} onChange={(event) => patch({ media_type: event.target.value as Cover["media_type"] })}>
          <option value="image">Photo</option><option value="video">Video</option><option value="gif">GIF</option>
        </select></label>
        <label>Published media URL<input type="url" value={cover.media_url} maxLength={2048} required onChange={(event) => patch({ media_url: event.target.value })} /></label>
        <label>Media description<input value={cover.alt_text ?? ""} maxLength={240} onChange={(event) => patch({ alt_text: event.target.value || null })} /></label>
        <fieldset>
          <legend>Adjust visible crop</legend>
          <p>0% is the left or top edge, 50% is center, and 100% is the right or bottom edge.</p>
          <label>Horizontal crop ({cover.focal_x}%)<input type="range" min="0" max="100" step="1" value={cover.focal_x} onChange={(event) => patch({ focal_x: event.target.valueAsNumber })} /></label>
          <label>Vertical crop ({cover.focal_y}%)<input type="range" min="0" max="100" step="1" value={cover.focal_y} onChange={(event) => patch({ focal_y: event.target.valueAsNumber })} /></label>
          <button type="button" className="outline-button" onClick={() => patch({ focal_x: 50, focal_y: 50 })}>Reset crop to 50% / 50%</button>
        </fieldset>
        <fieldset>
          <legend>Private upload and crop preview</legend>
          <p>JPG, PNG, WebP, GIF, MP4 or WebM up to 5 MiB. Uploads are not published. Use the same crop controls above to preview the shown area.</p>
          <label>Choose a private draft file
            <input key={draft?.id ?? "new"} type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </label>
          <button type="button" className="outline-button" disabled={busy || !file} onClick={() => void manageDraft("upload")}>Upload private draft</button>
          <button type="button" className="outline-button" disabled={busy} onClick={() => void manageDraft("reload")}>Load saved drafts</button>
          {drafts.length > 0 && <label>Saved drafts
            <select value={draft?.id ?? ""} onChange={(event) => {
              setConfirmDraftDelete(false);
              setDraft(drafts.find((item) => item.id === event.target.value) ?? null);
            }}>
              <option value="">Select a draft</option>
              {drafts.map((item, index) => <option key={item.id} value={item.id}>Draft {index + 1} ({item.media_type})</option>)}
            </select>
          </label>}
          {draft && <div>
            <p>Private 16:9 crop preview</p>
            <CampaignCover cover={{ ...cover, media_type: draft.media_type, media_url: draft.url }} />
            {confirmDraftDelete ? <>
              <p>Delete this private draft? The published cover will not change.</p>
              <button type="button" onClick={() => setConfirmDraftDelete(false)}>Cancel</button>
              <button type="button" onClick={() => void manageDraft("delete")}>Confirm draft deletion</button>
            </> : <button type="button" className="outline-button" onClick={() => setConfirmDraftDelete(true)}>Delete this draft</button>}
          </div>}
        </fieldset>
        {trusted && <div><p>16:9 published-cover preview</p><CampaignCover cover={preview.data} /></div>}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="form-actions">
        <button type="submit" className="primary-link" disabled={busy || !publicMediaBase}>{busy ? "Saving…" : "Save campaign cover"}</button>
        {active && !removing && <button type="button" className="outline-button" disabled={busy} onClick={() => setRemoving(true)}>Remove cover</button>}
      </div>
      {removing && <div role="group" aria-label="Confirm cover removal">
        <p>Remove the cover from the storefront? The source asset will not be deleted.</p>
        <button className="outline-button" type="button" disabled={busy} onClick={() => setRemoving(false)}>Cancel</button>
        <button className="outline-button" type="button" disabled={busy} onClick={() => void save(null)}>Confirm removal</button>
      </div>}
    </form>
  );
}
