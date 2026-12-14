"use client";

import { notifyAdminError, reportAdminResult } from "@/components/admin/report-admin-result";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { homepageCoverSchema, type HomepageCoverSettings } from "@/schemas/homepage-cover";
import { uploadSiteMedia } from "./upload-site-media";
import type { SiteAssetType } from "@/schemas/site-media";

export function HomepageCoverForm({ initialSettings, available = true }: { initialSettings: HomepageCoverSettings; available?: boolean }) {
  const [mode, setMode] = useState(initialSettings.mode === "countdown" ? "live" : initialSettings.mode);
  const [mediaUrl, setMediaUrl] = useState(initialSettings.mode === "media" ? initialSettings.mediaUrl : "");
  const [mediaType, setMediaType] = useState<SiteAssetType | undefined>(initialSettings.mode === "media" ? initialSettings.mediaType : undefined);
  const [posterUrl, setPosterUrl] = useState(initialSettings.mode === "media" ? initialSettings.posterUrl ?? "" : "");
  const [file, setFile] = useState<File | null>(null);
  const [poster, setPoster] = useState<File | null>(null);
  const [inputs, resetInputs] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (mode === "media" && !file && !mediaUrl) throw new Error("Choose a file for the brand cover.");
      let url = mediaUrl;
      let type = mediaType;
      let still = posterUrl;
      if (mode === "media" && file) {
        ({ url, type } = await uploadSiteMedia(file));
        setMediaUrl(url);
        setMediaType(type);
        setFile(null);
      }
      if (mode === "media" && poster) {
        still = (await uploadSiteMedia(poster, "image")).url;
        setPosterUrl(still);
        setPoster(null);
      }
      const parsed = homepageCoverSchema.safeParse(mode === "media"
        ? { mode, mediaUrl: url, mediaType: type, posterUrl: still || undefined }
        : { mode });
      if (!parsed.success) throw new Error("Choose a supported photo, video, or GIF for the cover.");
      const response = await fetch("/api/admin/homepage-cover", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const result = await reportAdminResult(response, "The cover could not be saved.");
      setMessage(result.message);
      if (result.success) resetInputs((key) => key + 1);
    } catch (error) {
      setMessage(notifyAdminError(error instanceof Error ? error.message : "The cover could not be saved. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="content-card sign-in-form homepage-cover-form" onSubmit={save}>
      <fieldset disabled={busy || !available}>
        <label>
          Cover mode
          <select value={mode} onChange={(event) => {
            setMode(event.currentTarget.value as "live" | "media");
            setMessage("");
          }}>
            <option value="live">Live Now</option>
            <option value="media">Brand media showcase</option>
          </select>
        </label>
        {mode === "media" && (
          <>
            <label>
              Upload brand cover
              <input key={`media-${inputs}`} type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)} />
              <span className="form-hint">{mediaUrl && !file ? "Existing cover stays attached unless you replace it." : "Photo, MP4, WebM, or GIF up to 5 MiB. No URL needed."}</span>
            </label>
            <label>
              Upload a still image (optional)
              <input key={`poster-${inputs}`} type="file" accept="image/jpeg,image/png,image/webp"
                onChange={(event) => setPoster(event.currentTarget.files?.[0] ?? null)} />
              <span className="form-hint">Shown when video is paused or unavailable.</span>
            </label>
            {(posterUrl || poster) && <button type="button" className="outline-button" onClick={() => {
              setPosterUrl(""); setPoster(null); resetInputs((key) => key + 1);
            }}>Remove still image</button>}
            <p className="form-hint">This is the normal homepage cover. A published Coming Soon countdown takes priority until launch.</p>
          </>
        )}
        <div className="form-actions">
          <button className="primary-link" type="submit">{busy ? "Publishing…" : "Publish cover"}</button>
          <Link className="outline-button" href="/">View homepage</Link>
        </div>
      </fieldset>
      <p role="status" className="form-message">{message}</p>
    </form>
  );
}
