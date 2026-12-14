"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/interactive";
import { notifyAdminError, reportAdminResult } from "./report-admin-result";

const names = { products: "product", categories: "category", drops: "drop", collections: "collection" } as const;
const detail = {
  products: "This removes the product from the shop, Products and Inventory. The product and all of its color and size variants must have zero stock. Photos, order history and digital ownership records are kept.",
  categories: "Only hidden and empty categories can be deleted. Move any products and subcategories first.",
  collections: "This removes the collection from the catalog and preserves its records. Linked drops must be moved or archived first.",
  drops: "This removes the drop from the catalog without deleting its products, media or history.",
};

export function CatalogRemoveButton({ resource, id, afterHref }: { resource: keyof typeof names; id: string; afterHref?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const archived = resource === "drops" || resource === "collections";
  const label = `${archived ? "Archive" : "Delete"} ${names[resource]}`;
  async function remove() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await reportAdminResult(await fetch("/api/admin/catalog/remove", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resource, id }),
      }), "Could not remove catalog record.");
      if (!result.success) { setError(result.message); return; }
      setOpen(false);
      if (afterHref) router.push(afterHref);
      else router.refresh();
    } catch {
      setError(notifyAdminError("Could not remove catalog record. Try again."));
    } finally { setBusy(false); }
  }
  return <>
    <button className="outline-button" type="button" onClick={() => { setError(""); setOpen(true); }}>{label}</button>
    <Dialog open={open} onClose={() => { if (!busy) setOpen(false); }} title={`${label}?`}>
      <p>{detail[resource]}</p>
      {error && <p role="alert">{error}</p>}
      <div className="form-actions">
        <button className="outline-button" type="button" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
        <button className="primary-link" type="button" onClick={() => void remove()} disabled={busy}>{busy ? "Working…" : label}</button>
      </div>
    </Dialog>
  </>;
}
