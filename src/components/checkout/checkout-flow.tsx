"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type FormEvent } from "react";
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
};

export function CheckoutFlow({ checkout, signedIn = false, configured = false }: {
  checkout: boolean; signedIn?: boolean; configured?: boolean;
}) {
  const mounted = useSyncExternalStore(subscribe, browser, server);
  const [editedCart, setCart] = useState<CartLine[] | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [method, setMethod] = useState("mmqr");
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
      {checkout && <h2>Delivery details</h2>}
      {checkout && configured && signedIn ? <form className="checkout-form" onSubmit={place}>
        <label>Name<input name="name" autoComplete="name" maxLength={100} required /></label>
        <label>Phone<input name="phone" autoComplete="tel" type="tel" minLength={5} maxLength={40} required /></label>
        <label>Delivery address<textarea name="address" autoComplete="street-address" minLength={5} maxLength={500} required /></label>
        <p>Doorstep delivery. Delivery fees are payable when the order arrives.</p>
        <label>Payment method<select value={method} onChange={(event) => setMethod(event.currentTarget.value)}>
          <option value="mmqr">MMQR · Pay for the items now</option>
          <option value="cod">Cash on delivery · 10,000 MMK deposit</option>
        </select></label>
        <button type="submit" className="primary-link" disabled={busy}>{busy ? "Creating order…" : "Place order and get QR"}</button>
      </form> : checkout && (!configured
        ? <p>Checkout is unavailable until the merchant payment QR is configured.</p>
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
  return <div className="content-card checkout-form">
    <h2>Pay by MMQR</h2>
    <p>Order reference: <strong>{receipt.order_number}</strong></p>
    <p>Pay now: <strong>{receipt.amount.toLocaleString("en-US")} MMK</strong></p>
    <p>Enter <strong>{receipt.payment_note}</strong> in your bank app’s payment note.</p>
    {/* eslint-disable-next-line @next/next/no-img-element -- The exact merchant QR pixels are needed for scanning. */}
    <img className="checkout-qr" src="/api/checkout/qr" width={240} height={240} alt="Garieva Prince merchant MMQR" />
    <a className="outline-button" href="/api/checkout/qr" download>Download QR</a>
    {receipt.balance_due > 0 && <p>Item balance due on arrival: {receipt.balance_due.toLocaleString("en-US")} MMK.</p>}
    <p>Delivery fees are paid on arrival. GP will email you after verifying the payment.</p>
    <Link className="text-link" href={`/account/orders/${encodeURIComponent(receipt.id)}`}>View your order</Link>
  </div>;
}
