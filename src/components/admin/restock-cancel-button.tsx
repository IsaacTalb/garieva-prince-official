"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { notifyAdminError, reportAdminResult } from "@/components/admin/report-admin-result";
import { Dialog } from "@/components/ui/interactive";

export function RestockCancelButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function cancel() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await reportAdminResult(await fetch("/api/admin/restock", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
      }), "The subscription could not be cancelled.");
      if (result.success) setOpen(false);
      router.refresh();
    } catch {
      notifyAdminError("The subscription could not be cancelled.");
    } finally {
      setBusy(false);
    }
  }
  return <>
    <button type="button" className="outline-button" onClick={() => setOpen(true)}>Cancel subscription</button>
    <Dialog open={open} onClose={() => { if (!busy) setOpen(false); }} title="Cancel restock subscription?">
      <p>Pending notifications will be cancelled. An email already being sent may still arrive.</p>
      <div className="form-actions">
        <button type="button" className="outline-button" disabled={busy} onClick={() => setOpen(false)}>Keep subscription</button>
        <button type="button" className="primary-link" disabled={busy} onClick={() => void cancel()}>{busy ? "Cancelling…" : "Confirm cancellation"}</button>
      </div>
    </Dialog>
  </>;
}
