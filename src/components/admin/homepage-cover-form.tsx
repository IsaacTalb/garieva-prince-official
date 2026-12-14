"use client";

import { notifyAdminError, reportAdminResult } from "@/components/admin/report-admin-result";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { homepageCoverSchema, type HomepageCoverSettings } from "@/schemas/homepage-cover";

export function HomepageCoverForm({ initialSettings, available = true }: { initialSettings: HomepageCoverSettings; available?: boolean }) {
  const [mode, setMode] = useState(initialSettings.mode);
  const [launchAt, setLaunchAt] = useState(initialSettings.mode === "countdown" ? initialSettings.launchAt.slice(0, 16) : "");
  const [mediaUrl, setMediaUrl] = useState(initialSettings.mode === "media" ? initialSettings.mediaUrl : "");
  const [posterUrl, setPosterUrl] = useState(initialSettings.mode === "media" ? initialSettings.posterUrl ?? "" : "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = homepageCoverSchema.safeParse(
      mode === "countdown" ? { mode, launchAt: launchAt + ":00Z" }
        : mode === "media" ? { mode, mediaUrl: mediaUrl.trim(), posterUrl: posterUrl.trim() || undefined }
          : { mode },
    );
    if (!parsed.success) {
      setMessage(notifyAdminError("Enter a valid launch time or a public HTTPS URL with a supported file extension."));
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/homepage-cover", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const result = await reportAdminResult(response, "The cover could not be saved.");
      setMessage(result.message);
    } catch {
      setMessage(notifyAdminError("The cover could not be saved. Please try again."));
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
            setMode(event.currentTarget.value as HomepageCoverSettings["mode"]);
            setMessage("");
          }}>
            <option value="live">Live Now</option>
            <option value="countdown">Coming Soon countdown</option>
            <option value="media">Brand media showcase</option>
          </select>
        </label>
        {mode === "countdown" && (
          <label>
            Launch date and time (UTC)
            <input type="datetime-local" required value={launchAt} onChange={(event) => setLaunchAt(event.currentTarget.value)} />
            <span className="form-hint">The cover switches to Live Now at this time.</span>
          </label>
        )}
        {mode === "media" && (
          <>
            <label>
              Cover media URL
              <input type="url" required maxLength={2048} value={mediaUrl} onChange={(event) => setMediaUrl(event.currentTarget.value)} />
              <span className="form-hint">Public HTTPS JPG, PNG, WebP, AVIF, GIF, MP4, MOV, or WebM. H.264 MP4 has the widest video support.</span>
            </label>
            <label>
              Still image URL (optional)
              <input type="url" maxLength={2048} value={posterUrl} onChange={(event) => setPosterUrl(event.currentTarget.value)} />
              <span className="form-hint">JPG, PNG, WebP, or AVIF. Shown when playback is paused or unavailable.</span>
            </label>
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
