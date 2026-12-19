"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { avatarEndpoint, maxAvatarBytes } from "@/lib/account/avatar-path";

const types = ["image/jpeg", "image/png", "image/webp"];

export function ProfileAvatarForm({ hasAvatar }: { hasAvatar: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  async function save(method: "POST" | "DELETE", photo?: File) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(false);
    setMessage("");
    try {
      const result = await fetch(avatarEndpoint, { method, body: photo,
        headers: photo ? { "Content-Type": photo.type } : undefined });
      if (!result.ok) {
        const response = await result.json().catch(() => null);
        throw new Error(response?.error ?? "Photo change failed. Refresh and try again.");
      }
      setFile(null);
      if (input.current) input.current.value = "";
      setConfirmRemoval(false);
      setMessage(method === "DELETE" ? "Profile photo removed." : "Profile photo saved.");
      router.refresh();
    } catch (reason) {
      setError(true);
      setMessage(reason instanceof Error ? reason.message : "Photo change failed. Refresh and try again.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (file) void save("POST", file);
  }

  return (
    <form className="profile-form" onSubmit={submit} aria-busy={busy}>
      <h3>Profile photo</h3>
      <p id="avatar-help">Uploads stay private. Choose a JPG, PNG, or WebP up to 2 MB.</p>
      <label>Choose photo
        <input ref={input} type="file" accept={types.join(",")} aria-describedby="avatar-help" disabled={busy} onChange={(event) => {
          const photo = event.currentTarget.files?.[0] ?? null;
          const invalid = Boolean(photo && (!types.includes(photo.type) || !photo.size || photo.size > maxAvatarBytes));
          setError(invalid);
          setMessage(invalid ? "Choose a JPG, PNG, or WebP image up to 2 MB." : "");
          setFile(invalid ? null : photo);
          if (invalid) event.currentTarget.value = "";
        }} />
      </label>
      <div className="form-actions">
        <button className="primary-link" disabled={busy || !file} type="submit">{hasAvatar ? "Replace photo" : "Upload photo"}</button>
        {hasAvatar && !confirmRemoval && <button className="outline-button" type="button" disabled={busy} onClick={() => setConfirmRemoval(true)}>Remove photo</button>}
      </div>
      {confirmRemoval && <div role="group" aria-label="Confirm photo removal">
        <p>Remove your current profile photo?</p>
        <div className="form-actions">
          <button className="outline-button" type="button" disabled={busy} onClick={() => setConfirmRemoval(false)}>Keep photo</button>
          <button className="outline-button" type="button" disabled={busy} onClick={() => void save("DELETE")}>Confirm removal</button>
        </div>
      </div>}
      <p role={error ? "alert" : "status"}>{busy ? "Updating profile photo…" : message}</p>
    </form>
  );
}
