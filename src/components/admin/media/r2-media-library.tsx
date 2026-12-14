"use client";

import { notifyAdminError, reportAdminResult } from "@/components/admin/report-admin-result";
import { useState, type FormEvent } from "react";
export function R2MediaLibrary({ productId }: { productId: string }) {
 const [busy, setBusy] = useState(false);
 const [message, setMessage] = useState("");
 async function upload(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const file = new FormData(event.currentTarget).get("image");
  if (!(file instanceof File) || !file.size) return;
  if (file.size > 5 * 1024 * 1024) { setMessage(notifyAdminError("Maximum size is 5 MiB.")); return; }
  setBusy(true); setMessage("Uploading to private staging?");
  try {
   const response = await fetch(`/api/admin/product-media/stage?productId=${encodeURIComponent(productId)}`, { method: "POST", headers: { "Content-Type": file.type }, body: file });
   const result = await reportAdminResult(response, "Upload failed.");
   setMessage(result.message);
  } catch { setMessage(notifyAdminError("Upload interrupted. Check staging records before retrying.")); }
  finally { setBusy(false); }
 }
 return <section aria-labelledby="media-staging-title"><h2 id="media-staging-title">Private media staging</h2>
 <p>JPEG, PNG or WebP, up to 5 MiB. Uploads stay private and do not change storefront images.</p>
 <form onSubmit={upload}><label>Product photograph<input type="file" name="image" accept="image/jpeg,image/png,image/webp" required disabled={busy} /></label><button disabled={busy} type="submit">{busy ? "Uploading?" : "Upload privately"}</button></form><p role="status">{message}</p></section>;
}
export default R2MediaLibrary;
