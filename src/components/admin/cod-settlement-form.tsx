"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { reportAdminResult, notifyAdminError } from "@/components/admin/report-admin-result";

export function CodSettlementForm({ orderId, merchandise, shipping }: {
  orderId: string; merchandise: number; shipping: number;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();
  async function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/payment-review/cod-settlement", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          orderId, merchandise: Number(fields.get("merchandise")), shipping: Number(fields.get("shipping")),
          reference: fields.get("reference"),
        }),
      });
      const result = await reportAdminResult(response, "Could not confirm COD collection.");
      setMessage(result.message);
      if (result.success) router.refresh();
    } catch {
      setMessage(notifyAdminError("Could not confirm COD collection. Refresh before retrying."));
    } finally {
      setBusy(false);
    }
  }
  return <form className="admin-catalog-filters" onSubmit={record} aria-busy={busy}>
    <label>Merchandise balance collected (MMK)<input type="number" name="merchandise" required
      min={merchandise} max={merchandise} step={1} defaultValue={merchandise} /></label>
    <label>Delivery fee collected separately (MMK)<input type="number" name="shipping" required
      min={0} max={shipping} step={1} defaultValue={0} /></label>
    <label>Unique collection receipt<input name="reference" required minLength={3} maxLength={80} /></label>
    <label><input type="checkbox" required /> I confirmed the full merchandise balance was collected. This unlocks an Owner Code.</label>
    <button type="submit" disabled={busy}>{busy ? "Recording…" : "Record collection"}</button>
    {message && <p role="status">{message}</p>}
  </form>;
}
