"use client";

import Link from "next/link";
import { ArrowRight, Check, ChevronLeft, LockKeyhole, QrCode, ShoppingBag, Truck } from "lucide-react";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { allowsCashOnDelivery, deliveryCities, deliveryCityLabels, type DeliveryCity } from "@/lib/checkout/delivery-cities";
import { isPaymentProofMime, maxPaymentProofBytes, proofReplacementExplanation, type ProofReplacementReason } from "@/lib/checkout/proof-image";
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
  proof_revision?: number | null;
  replacement_reason?: string | null;
};

const formatMMK = (amount: number) => `${amount.toLocaleString("en-US")} MMK`;
const checkoutSteps = ["Delivery", "Pay by QR", "Upload proof"];

function CheckoutSteps({ current }: { current: 1 | 2 | 3 | 4 }) {
  return <ol className={styles.steps} aria-label="Checkout progress">
    {checkoutSteps.map((label, index) => <li key={label} aria-current={current === index + 1 ? "step" : undefined}
      data-complete={current > index + 1 || undefined}>
      <span className={styles.stepNumber} aria-hidden="true">{current > index + 1 ? <Check size={14} /> : index + 1}</span>
      <span>{label}</span>
    </li>)}
  </ol>;
}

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
  if (!cart.length) return <div className={styles.empty}>
    <ShoppingBag size={34} strokeWidth={1.25} aria-hidden="true" />
    <h2>Your bag is empty</h2><p>Find something you want to make yours.</p>
    <Link className="primary-link" href="/products">Explore the shop <ArrowRight size={17} aria-hidden="true" /></Link>
  </div>;

  return <div className={styles.flow}>
    {checkout && <CheckoutSteps current={1} />}
    <div className={styles.columns}>
      <section className={styles.panel} aria-labelledby="checkout-delivery">
        <header className={styles.panelHeading}>
          <span className={styles.iconBadge}>{checkout ? <Truck size={22} aria-hidden="true" /> : <ShoppingBag size={22} aria-hidden="true" />}</span>
          <div><p className="eyebrow">{checkout ? "01 · Delivery" : "Your selection"}</p>
            <h2 id="checkout-delivery">{checkout ? "Delivery details" : "Ready to check out?"}</h2></div>
        </header>
        {checkout && configured && signedIn ? <form className={styles.checkoutForm} onSubmit={place}>
          <div className={styles.fields}>
            <label>Full name<input name="name" autoComplete="name" maxLength={100} required /></label>
            <label>Phone<input name="phone" autoComplete="tel" type="tel" minLength={5} maxLength={40} required /></label>
            <label>Delivery city<select name="city" value={city} required onChange={(event) => {
              const selected = event.currentTarget.value as DeliveryCity | "";
              setCity(selected);
              if (!allowsCashOnDelivery(selected)) setMethod("mmqr");
            }}>
              <option value="">Choose a city</option>
              {deliveryCities.map((value) => <option key={value} value={value}>{deliveryCityLabels[value]}</option>)}
            </select></label>
            <label>Township<input name="township" maxLength={100} required /></label>
            {city === "other" && <label className={styles.fullField}>City or town<input name="locality" autoComplete="address-level2" maxLength={100} required /></label>}
            <label className={styles.fullField}>Street address<textarea name="address" autoComplete="street-address" minLength={5} maxLength={500} required /></label>
          </div>
          <fieldset className={styles.choices}>
            <legend>Payment method</legend>
            <label className={styles.choice} data-selected={method === "mmqr"}>
              <input type="radio" name="methodChoice" value="mmqr" checked={method === "mmqr"} onChange={() => setMethod("mmqr")} />
              <QrCode size={20} aria-hidden="true" /><span><strong>Pay in full by MMQR</strong><small>Pay for your items now.</small></span>
            </label>
            <label className={styles.choice} data-selected={method === "cod"}>
              <input type="radio" name="methodChoice" value="cod" checked={method === "cod"} onChange={() => setMethod("cod")} disabled={!allowsCashOnDelivery(city)} />
              <Truck size={20} aria-hidden="true" /><span><strong>Cash on delivery</strong><small>10,000 MMK deposit. Yangon and Mandalay only.</small></span>
            </label>
          </fieldset>
          <button type="submit" className={`primary-link ${styles.action}`} disabled={busy}>
            {busy ? "Getting payment instructions…" : "Continue to MMQR"} <ArrowRight size={17} aria-hidden="true" />
          </button>
          <p className={styles.secure}><LockKeyhole size={14} aria-hidden="true" /> Your delivery details are private.</p>
        </form> : checkout && (!configured
          ? <p role="status">Checkout is temporarily unavailable. Please try again later.</p>
          : <Link href="/account/sign-in?next=checkout" className={`primary-link ${styles.action}`}>Sign in to checkout <ArrowRight size={17} aria-hidden="true" /></Link>)}
        {!checkout && <><p>Check the items in your bag before continuing to delivery and payment.</p>
          <Link href="/checkout" className={`primary-link ${styles.action}`}>Continue to checkout <ArrowRight size={17} aria-hidden="true" /></Link></>}
        {message && <p className={styles.error} role="alert">{message}</p>}
        <Link className={styles.back} href={checkout ? "/cart" : "/products"}><ChevronLeft size={16} aria-hidden="true" /> {checkout ? "Back to bag" : "Continue shopping"}</Link>
      </section>
      <aside className={`${styles.panel} ${styles.summary}`} aria-labelledby="checkout-summary">
        <header className={styles.panelHeading}>
          <div><p className="eyebrow">{cart.reduce((sum, item) => sum + item.quantity, 0)} in your bag</p>
            <h2 id="checkout-summary">Order summary</h2></div>
        </header>
        <ul className={styles.lines}>{cart.map((item, index) => <li key={`${item.productId}:${item.variantId}`}>
          <div><strong>{item.name}</strong><small>{[item.variant, `Qty ${item.quantity}`].filter(Boolean).join(" · ")}</small></div>
          <div><span>{formatMMK(item.price * item.quantity)}</span>
            <button type="button" className={styles.remove} onClick={() => remove(index)} disabled={busy} aria-label={`Remove ${item.name}`}>Remove</button></div>
        </li>)}</ul>
        <p className={styles.summaryTotal}><span>Estimated item total</span><strong>{formatMMK(total)}</strong></p>
        {checkout && method === "cod" && <p className={styles.deposit}><span>Deposit today</span><strong>10,000 MMK</strong></p>}
        <p className={styles.help}>Delivery fees are paid on arrival. Final item prices are confirmed when you continue.</p>
      </aside>
    </div>
  </div>;
}

export function PaymentInstructions({ receipt }: { receipt: Receipt }) {
  const reason = receipt.replacement_reason;
  const [submittedAt, setSubmittedAt] = useState(reason ? null : receipt.proof_submitted_at ?? null);
  const replacing = Boolean(reason && !submittedAt);
  const explanation = reason && Object.hasOwn(proofReplacementExplanation, reason)
    ? proofReplacementExplanation[reason as ProofReplacementReason]
    : "The payment team could not use the previous screenshot.";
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
        method: "POST", headers: {
          "Content-Type": file.type,
          ...(replacing && receipt.proof_revision ? { "X-Payment-Proof-Revision": String(receipt.proof_revision) } : {}),
        }, body: file,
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
    return <section className={styles.flow} aria-live="polite">
      <CheckoutSteps current={4} />
      <div className={`${styles.panel} ${styles.confirmation}`}>
        <span className={styles.iconBadge}><Check size={24} aria-hidden="true" /></span>
        <p className="eyebrow">Order {receipt.order_number}</p>
        <h2>Awaiting payment verification</h2>
        <p>Your screenshot was submitted. Garieva Prince will check the bank transaction and email you after approval. Please don’t pay again.</p>
        <Link className="primary-link" href={orderPath}>View your order <ArrowRight size={17} aria-hidden="true" /></Link>
      </div>
    </section>;
  }

  const proofForm = (
    <form className={`${styles.checkoutForm} ${styles.proofForm}`} onSubmit={uploadProof}>
      <label>Payment screenshot <span>JPG, PNG or WebP, up to 5 MiB</span>
        <input type="file" name="proof" accept="image/jpeg,image/png,image/webp" required disabled={uploading} />
      </label>
      <button type="submit" className={`primary-link ${styles.action}`} disabled={uploading}>
        {uploading ? "Uploading…" : replacing ? "Submit replacement screenshot" : "Submit payment proof"} <ArrowRight size={17} aria-hidden="true" />
      </button>
      {proofError && <p className={styles.error} role="alert">{proofError}</p>}
    </form>
  );
  if (replacing) return <section className={styles.flow}>
    <CheckoutSteps current={3} />
    <div className={styles.panel}>
      <p className="eyebrow">Order {receipt.order_number}</p>
      <h2>Replace your payment screenshot</h2>
      <p>{explanation} Upload a clearer copy of your original receipt. <strong>Do not pay again.</strong></p>
      {proofForm}
    </div>
  </section>;

  return <section className={styles.flow}>
    <CheckoutSteps current={2} />
    <div className={styles.columns}>
      <section className={styles.panel} aria-labelledby="checkout-qr-payment">
        <header className={styles.panelHeading}>
          <span className={styles.iconBadge}><QrCode size={23} aria-hidden="true" /></span>
          <div><p className="eyebrow">Order {receipt.order_number}</p><h2 id="checkout-qr-payment">Pay by MMQR</h2></div>
        </header>
        <p className={styles.payNow}><span>Pay now</span> <strong>{formatMMK(receipt.amount)}</strong></p>
        <div className={styles.referenceCard}>
          <span>Use this exact payment note:</span><strong>{receipt.payment_note}</strong>
          <button type="button" className="outline-button" onClick={copyNote}>Copy payment note</button>
          {copyStatus && <small role="status">{copyStatus}</small>}
        </div>
        <div className={styles.qrPanel}>
          {/* eslint-disable-next-line @next/next/no-img-element -- The exact merchant QR pixels are needed for scanning. */}
          <img className="checkout-qr" src="/api/checkout/qr" width={240} height={240} alt="Garieva Prince merchant MMQR" />
          <a className="outline-button" href="/api/checkout/qr" download>Download QR</a>
          <small>On the same phone? Save the QR and choose it from your payment app’s gallery if supported.</small>
        </div>
        {receipt.balance_due > 0 && <p>Item balance due on arrival: <strong>{formatMMK(receipt.balance_due)}</strong>.</p>}
        <p className={styles.help}>Delivery fees are paid on arrival.</p>
      </section>
      <section className={`${styles.panel} ${styles.summary}`} aria-labelledby="checkout-proof-title">
        <header className={styles.panelHeading}><div><p className="eyebrow">03 · After you pay</p>
          <h2 id="checkout-proof-title">Upload payment screenshot</h2></div></header>
        <p>Make sure the payment amount and note are visible. Only authorized staff can view your screenshot.</p>
        {proofForm}
        <Link className={styles.back} href={orderPath}>Finish later from your order</Link>
      </section>
    </div>
  </section>;
}
