"use client";

import { notifyAdminError, reportAdminResult } from "@/components/admin/report-admin-result";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Dialog } from "@/components/ui/interactive";

type DocumentInfo = {
  id: string;
  mimeType: string;
  uploadedAt: string;
} | null;

export function DeliveryChallanAdmin({
  orderId,
  courier,
  trackingNumber,
  document,
  canShip,
  canRecordTracking = false,
}: {
  orderId: string;
  courier: string | null;
  trackingNumber: string | null;
  document: DocumentInfo;
  canShip: boolean;
  canRecordTracking?: boolean;
}) {
  const router = useRouter();
  const [courierValue, setCourierValue] = useState(courier ?? "");
  const [trackingValue, setTrackingValue] = useState(trackingNumber ?? "");
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [message, setMessage] = useState("");

  async function saveTracking() {
    if (busy || !canRecordTracking) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/operations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "tracking", id: orderId, courier: courierValue, trackingNumber: trackingValue,
          expectedCourier: courier, expectedTracking: trackingNumber,
        }),
      });
      const result = await reportAdminResult(response, "Tracking could not be saved.");
      setMessage(result.message);
      if (result.success || response.status === 409) router.refresh();
    } catch {
      setMessage(notifyAdminError("Save not confirmed. Check the order before retrying."));
    } finally {
      setBusy(false);
    }
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fileInput = form.elements.namedItem("challan");
    const file =
      fileInput instanceof HTMLInputElement ? fileInput.files?.[0] : undefined;
    if (!file) {
      setMessage(notifyAdminError("Choose a PDF, JPEG, PNG, or WebP delivery document."));
      return;
    }

    const data = new FormData();
    data.set("courier", courierValue);
    data.set("trackingNumber", trackingValue);
    data.set("file", file);
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/orders/${encodeURIComponent(orderId)}/delivery-challan`,
        { method: "POST", body: data },
      );
      const result = await reportAdminResult(response, "The delivery document could not be uploaded.");
      setMessage(result.message);
      if (!result.success) return;
      form.reset();
      router.refresh();
    } catch {
      setMessage(notifyAdminError("The delivery document could not be uploaded. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!document || busy) return;
    setConfirmRemove(false);
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/orders/${encodeURIComponent(orderId)}/delivery-challan`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ documentId: document.id }),
        },
      );
      const result = await reportAdminResult(response, "The delivery challan could not be removed.");
      setMessage(result.message);
      if (!result.success) return;
      router.refresh();
    } catch {
      setMessage(notifyAdminError("The delivery challan could not be removed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="content-card delivery-challan-admin">
      <h2>Delivery challan</h2>
      <Dialog open={confirmRemove} onClose={() => setConfirmRemove(false)} title="Remove delivery challan?">
        <p>This removes the current document from the order.</p>
        <div className="form-actions">
          <button type="button" className="outline-button" onClick={() => setConfirmRemove(false)}>Keep document</button>
          <button type="button" className="primary-link" onClick={() => void remove()}>Remove challan</button>
        </div>
      </Dialog>
      {document ? (
        <div className="delivery-challan-current">
          <p>
            Current document: {document.mimeType} · uploaded {document.uploadedAt}
          </p>
          <div className="form-actions">
            <a
              className="outline-button"
              href={`/api/admin/orders/${encodeURIComponent(orderId)}/delivery-challan`}
              rel="noreferrer"
              target="_blank"
            >
              View current challan
            </a>
            <button
              className="outline-button"
              disabled={busy}
              onClick={() => setConfirmRemove(true)}
              type="button"
            >
              Remove challan
            </button>
          </div>
        </div>
      ) : (
        <p>No delivery document has been uploaded.</p>
      )}
      {!canShip ? (
        <p className="form-hint">
          Upload is enabled for orders whose payment is approved and whose status
          is paid, processing, or already shipped.
        </p>
      ) : (
        <form className="delivery-challan-form" onSubmit={upload}>
          <label>
            Courier
            <input
              maxLength={100}
              minLength={2}
              required
              value={courierValue}
              onChange={(event) => setCourierValue(event.currentTarget.value)}
            />
          </label>
          <label>
            Tracking number
            <input
              maxLength={100}
              minLength={2}
              required
              value={trackingValue}
              onChange={(event) => setTrackingValue(event.currentTarget.value)}
            />
          </label>
          {canRecordTracking && <>
            <button className="outline-button" type="button" onClick={saveTracking}
              disabled={busy || courierValue.trim().length < 2 || trackingValue.trim().length < 2}>
              Save tracking only
            </button>
            <p className="form-hint">Tracking is visible to the buyer. Upload the delivery challan when ready to mark this order shipped.</p>
          </>}
          <label>
            PDF, JPEG, PNG, or WebP (maximum 10 MB)
            <input
              accept="application/pdf,image/jpeg,image/png,image/webp"
              name="challan"
              required
              type="file"
            />
          </label>
          <button className="primary-link" disabled={busy} type="submit">
            {busy
              ? "Uploading..."
              : document
                ? "Replace delivery challan"
                : "Upload delivery challan"}
          </button>
        </form>
      )}
      <p className="form-message" role="status" aria-live="polite">
        {message}
      </p>
    </section>
  );
}
