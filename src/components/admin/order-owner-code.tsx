"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mail, Nfc } from "lucide-react";
import { Dialog } from "@/components/ui/interactive";
import { reportAdminResult, notifyAdminError } from "@/components/admin/report-admin-result";
import type { OrderCodeRecoveryItem } from "@/lib/nfc/order-code-recovery";

export function OrderOwnerCode({ orderId, items }: { orderId: string; items: OrderCodeRecoveryItem[] }) {
  const [selected, setSelected] = useState<OrderCodeRecoveryItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const router = useRouter();

  async function issue() {
    if (loading || !selected) return;
    setLoading(true);
    setStatus("");
    try {
      const response = await fetch("/api/admin/ownership-claims", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, productItemId: selected.id }),
      });
      const result = await reportAdminResult(response, "Could not email the Owner Code.");
      setStatus(result.message);
      setSelected(null);
      router.refresh();
    } catch {
      setStatus(notifyAdminError("Could not confirm delivery. Refresh the order before retrying."));
      setSelected(null);
    } finally {
      setLoading(false);
    }
  }

  return <section className="content-card" aria-labelledby="order-owner-code">
    <p className="eyebrow"><Nfc size={16} aria-hidden="true" /> Digital ownership</p>
    <h2 id="order-owner-code">Owner Code recovery</h2>
    <p>Send a code only when the buyer is ready to claim the garment. Each code expires after 24 hours.</p>
    <ul className="account-record-list">
      {items.map(item => <li key={item.id}>
        <strong>{item.productName} · {item.serial}</strong>
        <p>{item.state === "active" ? "A valid code already exists." : item.state === "expired" ? "No valid code. A replacement can be emailed." : "No code has been issued."}</p>
        {item.state !== "active" && <button type="button" className="outline-button" onClick={() => setSelected(item)}>
          <Mail size={16} aria-hidden="true" /> {item.state === "expired" ? "Email replacement code" : "Email Owner Code"}
        </button>}
      </li>)}
    </ul>
    {status && <p role="status">{status}</p>}
    <Dialog open={Boolean(selected)} title="Email an Owner Code?" onClose={() => { if (!loading) setSelected(null); }}>
      <p>Send a single-use code for {selected?.productName} to the customer email on this order. This does not mark the badge as verified or claim it for the buyer.</p>
      <div className="form-actions">
        <button type="button" className="outline-button" onClick={() => setSelected(null)} disabled={loading}>Cancel</button>
        <button type="button" className="primary-link" onClick={issue} disabled={loading}>{loading ? "Sending…" : "Email Owner Code"}</button>
      </div>
    </Dialog>
  </section>;
}
