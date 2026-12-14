"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { notifyAdminError, reportAdminResult } from "@/components/admin/report-admin-result";
import type { AdminRestockTarget } from "@/lib/admin/restock-admin";

export function RestockCreateForm({ targets, truncated }: {
  targets: AdminRestockTarget[];
  truncated: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const selected = values.get("target");
    const target = typeof selected === "string" && selected !== "" ? targets[Number(selected)] : null;
    if (!target || !values.has("permission")) return;
    setBusy(true);
    try {
      const result = await reportAdminResult(await fetch("/api/admin/restock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: target.product_id, variantId: target.variant_id, email: values.get("email"), requested: true,
        }),
      }), "The subscription could not be created.");
      if (result.success) {
        form.reset();
        router.refresh();
      }
    } catch {
      notifyAdminError("Could not verify whether the subscription was created.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="content-card" aria-labelledby="new-restock-title">
    <h2 id="new-restock-title">Add a restock subscription</h2>
    <p>Record a customer’s request for a sold-out item. This does not send an email now.</p>
    {targets.length === 0 ? <p>No active sold-out items are available.</p> :
      <form className="admin-operation-form admin-operation-form--editor" onSubmit={submit}>
        <label>Sold-out item
          <select name="target" required defaultValue="">
            <option value="" disabled>Choose a product or variant</option>
            {targets.map((target, index) => <option key={JSON.stringify([target.product_id, target.variant_id])} value={index}>
              {[target.name, target.color, target.size].filter(Boolean).join(" · ")}
              {target.variant_id && !target.color && !target.size ? ` · Variant ${target.variant_id.slice(0, 8)}` : ""}
            </option>)}
          </select>
        </label>
        {truncated && <p>Showing the first 100 eligible items.</p>}
        <label>Email<input name="email" type="email" required maxLength={254} /></label>
        <label><input name="permission" type="checkbox" required /> The customer asked to receive this restock alert.</label>
        <button type="submit" className="primary-link" disabled={busy}>{busy ? "Adding…" : "Add subscription"}</button>
      </form>}
  </section>;
}
