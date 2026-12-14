"use client";

import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/interactive";
import { getMediaType, accept } from "@/components/admin/catalog-create-asset-queue";
import { reportAdminResult } from "@/components/admin/report-admin-result";
import type { ComingSoonSettings } from "@/schemas/homepage-cover";

type Initial = { settings: ComingSoonSettings; published: ComingSoonSettings | null } | null;
type Action = "save_draft" | "publish" | "unpublish" | "delete";
const empty = { launchAt: "", heading: "Coming Soon", mediaUrl: undefined, mediaType: undefined } as const;

const noopSubscribe = () => () => undefined;
const browserReady = () => true;
const serverReady = () => false;

function asLocalInput(iso: string) {
  const date = new Date(iso);
  return Number.isFinite(date.getTime())
    ? new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
    : "";
}

export function ComingSoonForm({ initial, available }: { initial: Initial; available: boolean }) {
  const localReady = useSyncExternalStore(noopSubscribe, browserReady, serverReady);
  const [saved, setSaved] = useState(Boolean(initial));
  const [published, setPublished] = useState(Boolean(initial?.published));
  const [draft, setDraft] = useState<ComingSoonSettings>({ ...empty, mode: "countdown", ...initial?.settings });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"unpublish" | "delete" | null>(null);
  const [message, setMessage] = useState("");

  async function act(action: Action) {
    if (busy) return;
    setConfirm(null);
    setBusy(true);
    setMessage("");
    try {
      let settings = draft;
      if (action === "save_draft" || action === "publish") {
        if (!draft.launchAt || !draft.heading?.trim()) throw new Error("Enter a heading and launch date.");
        if (action === "publish" && Date.parse(draft.launchAt) <= Date.now()) throw new Error("Choose a future launch date.");
        if (file) {
          const mime = getMediaType(file);
          if (!mime || file.size < 1 || file.size > 5 * 1024 * 1024) throw new Error("Choose a supported picture, GIF or video up to 5 MiB.");
          const uploaded = await reportAdminResult<{ url: string; media_type: "image" | "gif" | "video" }>(
            await fetch("/api/admin/site-media", { method: "POST", headers: { "Content-Type": mime }, body: file }),
            "The cover could not be uploaded.",
          );
          if (!uploaded.success || !uploaded.data) { setMessage(uploaded.message); return; }
          settings = { ...draft, mediaUrl: uploaded.data.url, mediaType: uploaded.data.media_type };
          setDraft(settings);
          setFile(null);
        }
      }

      const response = await fetch("/api/admin/homepage-cover", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "save_draft" || action === "publish" ? { action, settings } : { action }),
      });
      const result = await reportAdminResult(response, "Could not save Coming Soon settings.");
      setMessage(result.message);
      if (result.success) {
        if (action === "delete") { setDraft({ mode: "countdown", ...empty }); setFile(null); setSaved(false); }
        if (action === "publish") setPublished(true);
        if (action === "delete" || action === "unpublish") setPublished(false);
        if (action === "save_draft" || action === "publish") setSaved(true);
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : "The change could not be saved.";
      setMessage(detail);
      toast.error(detail);
    } finally { setBusy(false); }
  }

  return (
    <section className="content-card sign-in-form homepage-cover-form" aria-labelledby="coming-soon-settings">
      <h2 id="coming-soon-settings">Coming Soon</h2>
      <p>{published ? "Published. Saving a draft does not change what visitors see." : "Unpublished. Your regular homepage remains live."}</p>
      {!available && <p role="status">Coming Soon storage is unavailable. The settings migration is required.</p>}
      <fieldset disabled={busy || !available}>
        <label>Heading<input value={draft.heading ?? "Coming Soon"} maxLength={100} onChange={(event) => setDraft({ ...draft, heading: event.target.value })} /></label>
        <label>Launch date and time (local)
          <input type="datetime-local" disabled={!localReady} value={localReady ? asLocalInput(draft.launchAt) : ""} onChange={(event) => {
            const value = event.target.value;
            const parsed = value ? new Date(value) : null;
            if (parsed && (!Number.isFinite(parsed.getTime()) || asLocalInput(parsed.toISOString()) !== value)) {
              setMessage("That local time is not available. Choose another time.");
              return;
            }
            setMessage("");
            setDraft({ ...draft, launchAt: parsed?.toISOString() ?? "" });
          }} />
          <small>Uses your browser’s time zone and stores the launch in UTC. At launch, the homepage returns to its regular cover.</small>
        </label>
        <label>Cover upload (optional)
          <input key={draft.mediaUrl ?? "unset"} type="file" accept={accept} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        </label>
        {draft.mediaUrl && !file && <div>
          <p>Cover is uploaded and ready to attach.</p>
          <button type="button" className="outline-button" onClick={() => setDraft({ ...draft, mediaType: undefined, mediaUrl: undefined })}>Remove cover from draft</button>
        </div>}
        <div className="form-actions">
          <button className="outline-button" type="button" onClick={() => void act("save_draft")}>Save draft</button>
          <button className="primary-link" type="button" onClick={() => void act("publish")}>Publish Coming Soon</button>
          {published && <button className="outline-button" type="button" onClick={() => setConfirm("unpublish")}>Unpublish</button>}
          {saved && <button className="outline-button" type="button" onClick={() => setConfirm("delete")}>Delete</button>}
        </div>
      </fieldset>
      <p role="status">{busy ? "Saving…" : message}</p>
      <Dialog open={Boolean(confirm)} onClose={() => setConfirm(null)} title={confirm === "delete" ? "Delete countdown?" : "Unpublish countdown?"}>
        <p>Your regular homepage will remain live.</p>
        <div className="form-actions">
          <button type="button" className="outline-button" onClick={() => setConfirm(null)}>Cancel</button>
          <button type="button" className="primary-link" onClick={() => { if (confirm) void act(confirm); }}>Confirm</button>
        </div>
      </Dialog>
    </section>
  );
}
