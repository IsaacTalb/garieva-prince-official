"use client";

import { useState } from "react";
import { reportAdminResult, notifyAdminError } from "@/components/admin/report-admin-result";
import { Dialog } from "@/components/ui/interactive";

type Outcome = { from: string; to: string; receiptDays: number; trackingOrders: number };

export function AdminSheetsSync({ spreadsheetId }: { spreadsheetId: string | null }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function sync() {
    if (busy) return;
    setBusy(true);
    setStatus("");
    setOutcome(null);
    try {
      const response = await fetch("/api/admin/reports/sheets", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }),
      });
      const result = await reportAdminResult<Outcome>(response, "Google did not confirm a refresh.");
      setStatus(result.message);
      if (result.success) setOutcome(result.data);
    } catch {
      setStatus(notifyAdminError("Could not confirm the Sheets refresh. Check the workbook before retrying."));
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }

  return <section className="content-card" aria-labelledby="gp-sheets-title">
    <h2 id="gp-sheets-title">Google Sheets snapshot</h2>
    <p>Send the last 90 days of verified receipts and order tracking to two dedicated tabs. Sheets never changes the store.</p>
    {spreadsheetId ? <>
      <p><a className="text-link" href={`https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`} target="_blank" rel="noreferrer">Open approved workbook</a></p>
      <button className="outline-button" type="button" onClick={() => setOpen(true)} disabled={busy}>Refresh Sheets</button>
      <Dialog title="Replace the GP snapshot?" open={open} onClose={() => { if (!busy) setOpen(false); }}>
        <p>This replaces the managed columns in GP Daily Receipts and GP Order Tracking for the rolling 90-day window.
          It does not write to any other tab. Keep manual notes in a different tab.</p>
        <div className="form-actions">
          <button type="button" className="outline-button" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
          <button type="button" className="primary-link" onClick={sync} disabled={busy}>{busy ? "Refreshing…" : "Replace snapshot"}</button>
        </div>
      </Dialog>
    </> : <p>Not connected. CSV downloads above still work.</p>}
    {status && <p role="status">{status}</p>}
    {outcome && <p>{outcome.from} to {outcome.to}: {outcome.receiptDays} receipt days and {outcome.trackingOrders} orders.</p>}
  </section>;
}
