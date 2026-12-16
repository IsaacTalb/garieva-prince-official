"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { allowsCashOnDelivery, deliveryCities, deliveryCityLabels, type DeliveryCity } from "@/lib/checkout/delivery-cities";
import { isPaymentProofMime, maxPaymentProofBytes } from "@/lib/checkout/proof-image";
import styles from "./checkout-flow.module.css";
import { readCart, writeCart, type CartLine } from "./cart-storage";

const empty: CartLine[] = [];
const subscribe = () => () => {};
const browser = () => true;
const server = () => false;

type Receipt = {
  id: string;
  order_number: string;
  total_amount: number;
  amount: number;
  balance_due: number;
  payment_note: string;
  proof_submitted_at?: string | null;
};

export function CheckoutFlow({ checkout, signedIn = false, configured = false }: {
  checkout: boolean; signedIn?: boolean; configured?: boolean;
}) {
  const mounted = useSyncExternalStore(subscribe, browser, server);
  const [editedCart, setCart] = useState<CartLine[] | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [method, setMethod] = useState("mmqr");
  const [city, setCity] = useState<DeliveryCity | "">("");
  const [requestId, setRequestId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const cart = editedCart ?? (mounted ? readCart() : empty);
  const total = cart.reduce((value, item) => value + item.price * item.quantity, 0);

  function remove(index: number) {
    const next = cart.filter((_, row) => row !== index);
    try {
      writeCart(next);
      setCart(next);
    } catch {
      setMessage("Could not save your cart.");
    }
  }

  async function place(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const id = requestId ?? crypto.randomUUID();
    setRequestId(id);
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: id, name: form.get("name"), phone: form.get("phone"), address: form.get("address"),
          city, township: form.get("township"), locality: city === "other" ? form.get("locality") : undefined,
          deliveryOption: "doorstep", method,
          lines: cart.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity })),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.order) {
        setMessage(result.error ?? "Could not place the order.");
        return;
      }
      setReceipt(result.order);
      try { writeCart([]); } catch { /* The order is still available from the account. */ }
      setCart([]);
    } catch {
      setMessage("Could not confirm the order. Retry to look up the same request.");
    } finally {
      setBusy(false);
    }
  }

  if (receipt) return <PaymentInstructions receipt={receipt} />;
  if (!mounted) return <p role="status">Loading your cart…</p>;
  if (!cart.length) return <div className="content-card"><h2>Your cart is empty</h2><Link className="text-link" href="/products">Explore the shop</Link></div>;

  return <div className="checkout-grid">
    <div className="content-card">
      {checkout && <><p className="eyebrow">Step 1 of 3</p><h2>Delivery details</h2></>}
      {checkout && configured && signedIn ? <form className="checkout-form" onSubmit={place}>
        <label>Name<input name="name" autoComplete="name" maxLength={100} required /></label>
        <label>Phone<input name="phone" autoComplete="tel" type="tel" minLength={5} maxLength={40} required /></label>
        <label>Delivery city<select name="city" value={city} required onChange={(event) => {
          const selected = event.currentTarget.value as DeliveryCity | "";
          setCity(selected);
          if (!allowsCashOnDelivery(selected)) setMethod("mmqr");
        }}>
          <option value="">Choose a city</option>
          {deliveryCities.map((value) => <option key={value} value={value}>{deliveryCityLabels[value]}</option>)}
        </select></label>
        {city === "other" && <label>City or town<input name="locality" autoComplete="address-level2" maxLength={100} required /></label>}
        <label>Township<input name="township" maxLength={100} required /></label>
        <label>Street address<textarea name="address" autoComplete="street-address" minLength={5} maxLength={500} required /></label>
        <p>Doorstep delivery. Delivery fees are payable when the order arrives.</p>
        <label>Payment method<select value={method} onChange={(event) => setMethod(event.currentTarget.value)}>
          <option value="mmqr">MMQR · Pay for the items now</option>
          <option value="cod" disabled={!allowsCashOnDelivery(city)}>Cash on delivery · 10,000 MMK deposit</option>
        </select></label>
        {!allowsCashOnDelivery(city) && <p className={styles.help}>Cash on delivery is available in Yangon and Mandalay only.</p>}
        <button type="submit" className="primary-link" disabled={busy}>{busy ? "Getting payment instructions…" : "Continue to MMQR"}</button>
      </form> : checkout && (!configured
        ? <p>Checkout is temporarily unavailable. Please try again later.</p>
        : <Link href="/account/sign-in" className="primary-link">Sign in to checkout</Link>)}
      {!checkout && <Link href="/checkout" className="primary-link">Continue to checkout</Link>}
      {message && <p role="status">{message}</p>}
    </div>
    <aside className="content-card">
      <h2>Order summary</h2>
      <ul>{cart.map((item, index) => <li key={`${item.productId}:${item.variantId}`}>
        {item.quantity} × {item.name}{item.variant && ` · ${item.variant}`}
        {" "}<button type="button" className="text-link" onClick={() => remove(index)} disabled={busy}>Remove</button>
      </li>)}</ul>
      <p>Estimated item total: {total.toLocaleString("en-US")} MMK</p>
      <p>Delivery fees are collected separately on arrival.</p>
    </aside>
  </div>;
}

export function PaymentInstructions({ receipt }: { receipt: Receipt }) {
  const [submittedAt, setSubmittedAt] = useState(receipt.proof_submitted_at ?? null);
  const [proofError, setProofError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [uploading, setUploading] = useState(false);
  const orderPath = `/account/orders/${encodeURIComponent(receipt.id)}`;

  async function copyNote() {
    try {
      await navigator.clipboard.writeText(receipt.payment_note);
      setCopyStatus("Note copied.");
    } catch {
      setCopyStatus("Couldn’t copy. Select the note above and copy it manually.");
    }
  }

  async function uploadProof(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("proof");
    if (!(file instanceof File) || !isPaymentProofMime(file.type) || file.size === 0 || file.size > maxPaymentProofBytes) {
      setProofError("Choose a JPG, PNG, or WebP image up to 5 MiB.");
      return;
    }
    setUploading(true);
    setProofError("");
    try {
      const response = await fetch(`/api/account/orders/${encodeURIComponent(receipt.id)}/payment-proof`, {
        method: "POST", headers: { "Content-Type": file.type }, body: file,
      });
      const result = await response.json();
      if (!response.ok || typeof result.submittedAt !== "string") {
        setProofError(result.error ?? "Could not upload the screenshot. Try again from your order.");
        return;
      }
      setSubmittedAt(result.submittedAt);
    } catch {
      setProofError("Could not confirm the upload. You can retry from your order without paying again.");
    } finally {
      setUploading(false);
    }
  }

  if (submittedAt) {
    return <section className={`content-card ${styles.paymentFrame}`} aria-live="polite">
      <p className="eyebrow">Order {receipt.order_number}</p>
      <h2>Awaiting payment verification</h2>
      <p>Your screenshot was submitted. Garieva Prince will check the bank transaction and email you after approval. Please don’t pay again.</p>
      <Link className="text-link" href={orderPath}>View your order</Link>
    </section>;
  }

  return <section className={`content-card ${styles.paymentFrame}`}>
    <p className="eyebrow">Order {receipt.order_number} · Step 2 of 3</p>
    <h2>Pay by MMQR</h2>
    <p>Pay now: <strong>{receipt.amount.toLocaleString("en-US")} MMK</strong></p>
    <div className={styles.referenceCard}>
      <span>Add this exact note in your payment app:</span>
      <strong>{receipt.payment_note}</strong>
      <button type="button" className="outline-button" onClick={copyNote}>Copy payment note</button>
      {copyStatus && <small role="status">{copyStatus}</small>}
    </div>
    <div className={styles.qrPanel}>
      {/* eslint-disable-next-line @next/next/no-img-element -- The exact merchant QR pixels are needed for scanning. */}
      <img className="checkout-qr" src="/api/checkout/qr" width={240} height={240} alt="Garieva Prince merchant MMQR" />
      <a className="outline-button" href="/api/checkout/qr" download>Download QR</a>
      <small>On the same phone? Save the QR and select it from your payment app’s gallery if supported.</small>
    </div>
    {receipt.balance_due > 0 && <p>Item balance due on arrival: <strong>{receipt.balance_due.toLocaleString("en-US")} MMK</strong>.</p>}
    <p className={styles.help}>Delivery fees are paid on arrival.</p>
    <form className={`checkout-form ${styles.proofForm}`} onSubmit={uploadProof}>
      <p className="eyebrow">Step 3 of 3</p>
      <h3>Upload payment screenshot</h3>
      <p>Upload the receipt from your bank or wallet app after paying. Make sure the amount and payment note are visible. Only authorized payment staff can view it.</p>
      <label>Payment screenshot (JPG, PNG, WebP; up to 5 MiB)
        <input type="file" name="proof" accept="image/jpeg,image/png,image/webp" required disabled={uploading} />
      </label>
      <button type="submit" className="primary-link" disabled={uploading}>{uploading ? "Uploading…" : "Submit payment proof"}</button>
      {proofError && <p role="alert">{proofError}</p>}
    </form>
    <Link className="text-link" href={orderPath}>Finish later from your order</Link>
  </section>;
}
