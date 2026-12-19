"use client";

import Link from "next/link";
import { ArrowRight, Check, ChevronLeft, LockKeyhole, QrCode, RefreshCw, ShoppingBag, Truck } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { allowsCashOnDelivery, deliveryCities, deliveryCityLabels, type DeliveryCity } from "@/lib/checkout/delivery-cities";
import { isPaymentProofMime, maxPaymentProofBytes, proofReplacementExplanation, type ProofReplacementReason } from "@/lib/checkout/proof-image";
import styles from "./checkout-flow.module.css";
import { readCart, writeCart, type CartLine } from "./cart-storage";
import { cartKey, readIntent, rememberIntent, type CheckoutIntent } from "./checkout-intent";
import { uploadPaymentProof } from "./upload-proof";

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
  delivery_fee: number;
  method?: string;
  status?: string;
  payment_status?: string;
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

function finishIntent(userId: string, saved: CheckoutIntent) {
  // A second tab may have changed the bag while this request was in flight.
  if (saved.cart !== cartKey(readCart())) return;
  try {
    writeCart([]);
    rememberIntent(userId, { id: saved.id, cart: cartKey([]) });
  } catch { /* Keep the original pointer so a retry still finds this order. */ }
}

export function CheckoutFlow({ checkout, customerId, configured = false }: {
  checkout: boolean; customerId?: string; configured?: boolean;
}) {
  const mounted = useSyncExternalStore(subscribe, browser, server);
  const [editedCart, setCart] = useState<CartLine[] | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [choice, setMethod] = useState("mmqr");
  const [city, setCity] = useState<DeliveryCity | "">("");
  const intent = useRef<CheckoutIntent | null>(null);
  const placing = useRef(false);
  const [restoring, setRestoring] = useState(Boolean(checkout && customerId));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const cart = editedCart ?? (mounted ? readCart() : empty);
  const total = cart.reduce((value, item) => value + item.price * item.quantity, 0);

  const method = total >= 10_000 && allowsCashOnDelivery(city) ? choice : "mmqr";

  useEffect(() => {
    if (!checkout || !customerId) return;
    const controller = new AbortController();
    let disposed = false;
    async function restore(userId: string) {
      const saved = readIntent(userId, readCart());
      if (!saved) return;
      intent.current = saved;
      const timeout = window.setTimeout(() => controller.abort(), 12_000);
      try {
        const response = await fetch(`/api/checkout?requestId=${encodeURIComponent(saved.id)}`, {
          cache: "no-store", signal: controller.signal,
        });
        // A request might still be in progress. Keep its ID even after a 404.
        if (response.status === 404) return;
        const result = await response.json();
        if (!response.ok || result.order?.id !== saved.id) throw new Error();
        if (controller.signal.aborted) return;
        finishIntent(userId, saved);
        setReceipt(result.order);
      } catch {
        if (!disposed) setMessage("Couldn’t check your last request. Check My Orders or retry with the same bag.");
      } finally {
        window.clearTimeout(timeout);
      }
    }
    restore(customerId).finally(() => { if (!disposed) setRestoring(false); });
    return () => { disposed = true; controller.abort(); };
  }, [checkout, customerId]);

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
    if (!customerId || placing.current || !cart.length) return;
    const form = new FormData(event.currentTarget);
    const signature = cartKey(cart);
    const saved = intent.current?.cart === signature ? intent.current : { id: crypto.randomUUID(), cart: signature };
    intent.current = saved;
    placing.current = true;
    rememberIntent(customerId, saved);
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/checkout", {
        method: "POST", signal: AbortSignal.timeout(30_000), headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: saved.id, name: form.get("name"), phone: form.get("phone"), address: form.get("address"),
          city, township: form.get("township"), locality: city === "other" ? form.get("locality") : undefined,
          deliveryOption: "doorstep", method,
          lines: cart.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity })),
        }),
      });
      const result = await response.json();
      if (!response.ok || result.order?.id !== saved.id) {
        setMessage(result.error ?? "Could not place the order.");
        return;
      }
      setReceipt(result.order);
      finishIntent(customerId, saved);
    } catch {
      setMessage("Could not confirm the order. Retry to look up the same request.");
    } finally {
      placing.current = false;
      setBusy(false);
    }
  }

  if (receipt && (receipt.status !== "pending" || receipt.payment_status !== "pending")) {
    return <div className={styles.empty}><h2>This order is no longer awaiting payment.</h2>
      <Link href={`/account/orders/${encodeURIComponent(receipt.id)}`}>View your order</Link></div>;
  }
  if (receipt) return <PaymentInstructions receipt={receipt} />;
  if (restoring) return <p role="status">Checking your bag and recent order…</p>;
  if (!mounted) return <p role="status">Loading your cart…</p>;
  if (!cart.length) return <div className={styles.empty}>
    <ShoppingBag size={34} strokeWidth={1.25} aria-hidden="true" />
    {message && <p role="alert">{message}</p>}
    {customerId && <Link href="/account/orders">Check My Orders</Link>}
    <h2>Your bag is empty</h2><p>Find something you want to make yours.</p>
    <Link className="primary-link" href="/products">Explore the shop <ArrowRight size={17} aria-hidden="true" /></Link>
  </div>;

  const paused = checkout && !configured;
  return <div className={styles.flow}>
    {checkout && !paused && <CheckoutSteps current={1} />}
    <div className={styles.columns}>
      <section className={styles.panel} aria-labelledby="checkout-delivery">
        {paused ? <div className={styles.paused}>
          <span className={styles.iconBadge}><QrCode size={22} aria-hidden="true" /></span>
          <h2 id="checkout-delivery">Payments are paused</h2>
          <p role="status">Your bag is saved on this device. We can’t accept MMQR payments or cash-on-delivery deposits right now.</p>
          <button type="button" className={`primary-link ${styles.action}`} onClick={() => window.location.reload()}>
            <RefreshCw size={16} aria-hidden="true" /> Check again
          </button>
          <p>Already paid? <Link href="/account/orders">Open My Orders</Link> to upload your screenshot. Don’t pay again.</p>
        </div> : <header className={styles.panelHeading}>
          <span className={styles.iconBadge}>{checkout ? <Truck size={22} aria-hidden="true" /> : <ShoppingBag size={22} aria-hidden="true" />}</span>
          <div><p className="eyebrow">{checkout ? "01 · Delivery" : "Your selection"}</p>
            <h2 id="checkout-delivery">{checkout ? "Delivery details" : "Ready to check out?"}</h2></div>
        </header>}
        {checkout && configured && customerId ? <form className={styles.checkoutForm} onSubmit={place}>
          <div className={styles.fields}>
            <label>Full name<input name="name" autoComplete="name" maxLength={100} required /></label>
            <label>Phone<input name="phone" autoComplete="tel" type="tel" minLength={5} maxLength={40} required /></label>
            <label>Delivery city<select name="city" value={city} disabled={busy} required onChange={(event) => {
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
          <fieldset className={styles.choices} disabled={busy}>
            <legend>Payment method</legend>
            <label className={styles.choice} data-selected={method === "mmqr"}>
              <input type="radio" name="methodChoice" value="mmqr" checked={method === "mmqr"} onChange={() => setMethod("mmqr")} />
              <QrCode size={20} aria-hidden="true" /><span><strong>Pay in full by MMQR</strong><small>Pay for your items now.</small></span>
            </label>
            <label className={styles.choice} data-selected={method === "cod"}>
              <input type="radio" name="methodChoice" value="cod" checked={method === "cod"} onChange={() => setMethod("cod")} disabled={!allowsCashOnDelivery(city) || total < 10_000} />
              <Truck size={20} aria-hidden="true" /><span><strong>Cash on delivery</strong><small>10,000 MMK deposit. Yangon and Mandalay only. {total < 10_000 && "Minimum order: 10,000 MMK."}</small></span>
            </label>
          </fieldset>
          <button type="submit" className={`primary-link ${styles.action}`} disabled={busy}>
            {busy ? "Getting payment instructions…" : "Continue to MMQR"} <ArrowRight size={17} aria-hidden="true" />
          </button>
          <p className={styles.secure}><LockKeyhole size={14} aria-hidden="true" /> This reserves your items. Payment is verified after you upload proof.</p>
        </form> : checkout && configured &&
          <Link href="/account/sign-in?next=checkout" className={`primary-link ${styles.action}`}>Sign in to checkout <ArrowRight size={17} aria-hidden="true" /></Link>}
        {!checkout && <><p>Check the items in your bag before continuing to delivery and payment.</p>
          <Link href="/checkout" className={`primary-link ${styles.action}`}>Continue to checkout <ArrowRight size={17} aria-hidden="true" /></Link></>}
        {message && <p className={styles.error} role="alert">{message} {customerId && <Link href="/account/orders">Check My Orders</Link>}</p>}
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
        {!paused && <p className={styles.help}>Delivery fees are paid on arrival. Final item prices are confirmed when you continue.</p>}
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
  const [progress, setProgress] = useState<number | null>(null);
  const uploading = progress !== null;
  const [qrFailed, setQrFailed] = useState(false);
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
    if (uploading) return;
    const form = new FormData(event.currentTarget);
    const file = form.get("proof");
    if (!(file instanceof File) || !isPaymentProofMime(file.type) || file.size === 0 || file.size > maxPaymentProofBytes) {
      setProofError("Choose a JPG, PNG, or WebP image up to 5 MiB.");
      return;
    }
    setProgress(0);
    setProofError("");
    try {
      const submitted = await uploadPaymentProof(receipt.id, file, replacing ? receipt.proof_revision ?? null : null, setProgress);
      setSubmittedAt(submitted);
    } catch (error) {
      setProofError(error instanceof Error ? error.message : "Could not confirm the upload.");
    } finally {
      setProgress(null);
    }
  }

  if (submittedAt) {
    return <section className={styles.flow} aria-live="polite">
      <CheckoutSteps current={4} />
      <div className={`${styles.panel} ${styles.confirmation}`}>
        <span className={styles.iconBadge}><Check size={24} aria-hidden="true" /></span>
        <p className="eyebrow">Order {receipt.order_number}</p>
        <h2>Awaiting payment verification</h2>
        <p>Your screenshot is in manual review. Garieva Prince will check the bank transaction and email you after approval. Please don’t pay again.</p>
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
        {uploading ? progress === 100 ? "Saving screenshot…" : `Uploading ${progress}%` : replacing ? "Submit replacement screenshot" : "Submit payment proof"} <ArrowRight size={17} aria-hidden="true" />
      </button>
      {uploading && <progress aria-label="Payment screenshot upload" value={progress} max={100} />}
      {proofError && <p className={styles.error} role="alert">{proofError} Retry here or <Link href={orderPath}>check your order</Link>. Don’t pay again.</p>}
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
          <div><p className="eyebrow">Order {receipt.order_number}</p><h2 id="checkout-qr-payment">{receipt.method === "cod" ? "Pay your COD deposit" : "Pay by MMQR"}</h2></div>
        </header>
        <p className={styles.payNow}><span>Pay now</span> <strong>{formatMMK(receipt.amount)}</strong></p>
        <p className={styles.help}>Already paid? Skip to proof upload. Don’t pay again.</p>
        <div className={styles.referenceCard}>
          <span>Enter this exact note in your wallet, then return to upload proof:</span><strong>{receipt.payment_note}</strong>
          <button type="button" className="outline-button" onClick={copyNote}>Copy payment note</button>
          {copyStatus && <small role="status">{copyStatus}</small>}
        </div>
        <div className={styles.qrPanel}>
          {qrFailed ? <>
            <p role="alert">The merchant QR couldn’t load. Your order is saved. If you’ve paid, upload proof below without paying again.</p>
            <button type="button" className="outline-button" onClick={() => setQrFailed(false)}>Retry QR</button>
          </> : <>
            {/* eslint-disable-next-line @next/next/no-img-element -- The exact merchant QR pixels are needed for scanning. */}
            <img onError={() => setQrFailed(true)} className="checkout-qr" src="/api/checkout/qr" width={240} height={240} alt="Garieva Prince merchant MMQR" />
            <a className="outline-button" href="/api/checkout/qr?download=1" download>Download QR</a>
            <small>On the same phone? Save the QR and choose it from your payment app’s gallery if supported.</small>
          </>}
        </div>
        <p className={styles.deposit}><span>Remaining on delivery</span><strong>{formatMMK(receipt.balance_due)}</strong></p>
        <p className={styles.help}>Delivery fee: {formatMMK(receipt.delivery_fee)} currently listed. Any final fee is separate and payable on arrival.</p>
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
