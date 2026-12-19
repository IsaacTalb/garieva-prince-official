"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { publicProfilePath } from "@/lib/account/public-profile-path";

type Sharing = { username: string | null; enabled: boolean };

export function PublicProfileSettings({ sharing }: { sharing: Sharing | null }) {
  const [saved, setSaved] = useState(sharing);
  const [enabled, setEnabled] = useState(sharing?.enabled ?? false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!saved || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/account/public-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: saved.username, enabled }),
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.error ?? "Could not save profile sharing.");
        return;
      }
      setSaved(result);
      setEnabled(result.enabled);
      setMessage(result.enabled ? "Your public profile is live." : "Your profile is private.");
    } catch {
      setMessage("Could not confirm profile sharing. Refresh before trying again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="profile-form" onSubmit={save}>
      <fieldset disabled={!saved || busy}>
        <legend>Public profile link</legend>
        <p className="form-hint">
          Share your display name, username, bio and social links marked public. Your uploaded photo, phone, email, orders and wardrobe stay off this page. If you change your username, publish the new link separately.
        </p>
        {!saved && <p className="form-hint">Public profiles are not available yet.</p>}
        {saved && !saved.username && <p className="form-hint">Save a username below first to get your own link.</p>}
        {saved?.username && <p className="form-hint">
          Your address: {saved.enabled
            ? <Link prefetch={false} className="text-link" href={publicProfilePath(saved.username)}>{publicProfilePath(saved.username)}</Link>
            : publicProfilePath(saved.username)}
        </p>}
        <label className="checkbox-field">
          <input type="checkbox" checked={enabled} disabled={!saved?.username && !enabled} onChange={(event) => setEnabled(event.target.checked)} />
          Make my profile public
        </label>
        <div className="form-actions">
          <button type="submit" className="outline-button" disabled={!saved || busy
            || enabled === saved.enabled}>
            {busy ? "Saving…" : "Save sharing settings"}
          </button>
          <p role="status">{message}</p>
        </div>
      </fieldset>
    </form>
  );
}
