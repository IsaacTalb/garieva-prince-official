"use client";

import { notifyAdminError, reportAdminResult } from "@/components/admin/report-admin-result";
import { useState, type FormEvent } from "react";
export function MediaMetadataEditor({ productId, rows }: { productId: string; rows: { id: number; alt: string; position: number }[] }) {
 const [message, setMessage] = useState("");
 async function save(event: FormEvent<HTMLFormElement>) {
  event.preventDefault(); const form = new FormData(event.currentTarget);
  setMessage("Saving?");
  try { const response = await fetch("/api/admin/product-media/metadata", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId, mediaId: Number(form.get("id")), alt: form.get("alt"), position: Number(form.get("position")) }) }); setMessage((await reportAdminResult(response, "Not saved. Check the media record and values.")).message); }
  catch { setMessage(notifyAdminError("Save failed. Please retry.")); }
 }
 return <section><h2>Published media descriptions and order</h2><p>Changing order or text does not change stock. Public images remain public when a product is hidden.</p>{rows.length ? rows.map(row => <form key={row.id} onSubmit={save}><input type="hidden" name="id" value={row.id} /><label>Alternative text<input name="alt" required maxLength={500} defaultValue={row.alt} /></label><label>Position (lower first)<input name="position" type="number" min={0} max={999} required defaultValue={row.position} /></label><button type="submit">Save image {row.id}</button></form>) : <p>No published media.</p>}<p role="status">{message}</p></section>;
}
