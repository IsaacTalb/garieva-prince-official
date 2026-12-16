"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { reportAdminResult, notifyAdminError } from "./report-admin-result";

export function StaffAccessForm({ email }: { email?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    try {
      const response = await fetch("/api/admin/staff-access", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email ?? String(data.get("email")).trim(), role: email ? "revoke" : data.get("role") }),
      });
      const result = await reportAdminResult(response, "Could not update staff access.");
      if (result.success) { form.reset(); router.refresh(); }
    } catch {
      notifyAdminError("Could not update staff access.");
    } finally {
      setBusy(false);
    }
  }
  return <form onSubmit={submit} className="admin-catalog-filters" aria-busy={busy}>
    {email ? <label><input required type="checkbox" /> Confirm revocation</label> : <>
      <label>Existing verified account email<input type="email" name="email" required maxLength={254} /></label>
      <label>Workspace role<select name="role" defaultValue="stock_keeper">
        <option value="stock_keeper">Stock keeper</option><option value="fulfillment">Fulfillment staff</option>
      </select></label>
    </>}
    <button type="submit" disabled={busy}>{busy ? "Saving…" : email ? "Revoke access" : "Save staff role"}</button>
  </form>;
}
