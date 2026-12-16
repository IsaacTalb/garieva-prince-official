"use client";

import { notifyAdminError, reportAdminResult } from "@/components/admin/report-admin-result";

import { proofReplacementExplanation, proofReplacementReasons } from "@/lib/checkout/proof-image";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export function PaymentReviewForm({ orderId, amount, note, pending, emailState, awaitingProof = false, proofRevision, replacementRequested = false }: {
  orderId: string; amount: number; note: string; pending: boolean; emailState: string; awaitingProof?: boolean; proofRevision?: number; replacementRequested?: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>, action: "approve" | "cancel" | "retry_email" | "request_replacement") {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "");
    const details = action === "approve" ? {
      amount: Number(read("amount")), note: read("note"), transaction: read("transaction"),
      deliveryFee: Number(read("deliveryFee")), courier: read("courier"), tracking: read("tracking"), proofRevision,
    } : action === "cancel" ? { reason: read("reason") } : action === "request_replacement" ? { proofRevision, reason: read("reason") } : {};
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/payment-review", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, action, ...details }),
      });
      const result = await reportAdminResult(response, "Could not verify the result. Reload this order before retrying.");
      setMessage(result.message);
      router.refresh();
    } catch {
      setMessage(notifyAdminError("Could not verify the result. Reload this order before retrying."));
    } finally {
      setBusy(false);
    }
  }

  return <section className="content-card">
    <h2>MMQR payment review</h2>
    <p>Expected {amount.toLocaleString("en-US")} MMK · Bank note: <strong>{note}</strong></p>
    {pending ? <>
      {replacementRequested ? <p>A replacement screenshot was requested in My Orders. No payment status was changed.</p> : awaitingProof ? <p>Waiting for the customer’s screenshot. Verify the bank transaction after the screenshot is submitted.</p> :
      <form className="checkout-form" onSubmit={(event) => submit(event, "approve")}>
        <label>Amount received (MMK)<input name="amount" required type="number" min={1} /></label>
        <label>Bank payment note<input name="note" required maxLength={80} /></label>
        <label>Bank transaction ID<input name="transaction" required minLength={3} maxLength={120} /></label>
        <label>Delivery fee payable at doorstep (MMK)<input name="deliveryFee" required type="number" min={0} max={100000000} /></label>
        <label>Courier (optional)<input name="courier" maxLength={100} /></label>
        <label>Tracking number (optional)<input name="tracking" maxLength={120} /></label>
        <button type="submit" className="primary-link" disabled={busy}>Verify payment and email customer</button>
      </form>}
      {proofRevision && !replacementRequested ? <details>
        <summary>Request a replacement screenshot</summary>
        <form className="checkout-form" onSubmit={(event) => submit(event, "request_replacement")}>
          <label>Reason to show the buyer<select name="reason" required defaultValue="">
            <option value="" disabled>Choose a reason</option>
            {proofReplacementReasons.map((reason) => <option key={reason} value={reason}>{proofReplacementExplanation[reason]}</option>)}
          </select></label>
          <p>The request appears in My Orders only. It will not send an email, ask the buyer to pay again, cancel, or approve their order.</p>
          <label><input type="checkbox" required /> Confirm that the buyer should replace the screenshot.</label>
          <button className="outline-button" type="submit" disabled={busy}>Request replacement</button>
        </form>
      </details> : null}
      <details>
        <summary>Cancel unpaid order</summary>
        <form className="checkout-form" onSubmit={(event) => submit(event, "cancel")}>
          <label>Reason<input name="reason" required minLength={3} maxLength={300} /></label>
          <button className="outline-button" type="submit" disabled={busy}>Cancel and release stock</button>
        </form>
      </details>
    </> : <>
      <p>Confirmation email: {emailState}</p>
      {emailState === "failed" && <form onSubmit={(event) => submit(event, "retry_email")}>
        <button className="outline-button" type="submit" disabled={busy}>Retry confirmation email</button>
      </form>}
    </>}
    {message && <p role="status">{message}</p>}
  </section>;
}
