"use client";

import { useState, type FormEvent } from "react";

type ProductVariant = {
  id: string;
  size: string | null;
  colorName: string | null;
  stock: number;
};

export function RestockNotificationForm({
  productId,
  productStock,
  variants,
  signedIn,
  compact = false,
}: {
  productId: string;
  productStock: number;
  variants: ProductVariant[];
  signedIn: boolean;
  compact?: boolean;
}) {
  const [variantId, setVariantId] = useState(variants[0]?.id ?? "");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const selectedVariant = variants.find((variant) => variant.id === variantId);
  const available = selectedVariant
    ? selectedVariant.stock > 0
    : variants.length === 0 && productStock > 0;

  async function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");

    try {
      const response = await fetch("/api/restock/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          variantId: variants.length ? variantId : null,
          email: signedIn ? undefined : email,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(
          result.error ?? "We couldn't save your restock notification request.",
        );
        return;
      }
      setMessage("You're on the list. We'll email you when it's back.");
    } catch {
      setMessage("We couldn't save your request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={compact ? undefined : "content-card"} aria-live="polite">
      {!compact && variants.length > 0 && (
        <label>
          Size and colour
          <select
            value={variantId}
            onChange={(event) => {
              setVariantId(event.currentTarget.value);
              setMessage("");
            }}
          >
            {variants.map((variant) => (
              <option key={variant.id} value={variant.id}>
                {[variant.colorName, variant.size].filter(Boolean).join(" / ") ||
                  "Standard"}
              </option>
            ))}
          </select>
        </label>
      )}

      {available ? (
        <p>This option is currently available.</p>
      ) : (
        <form onSubmit={subscribe}>
          {!compact && <p>Out of stock? We can let you know when this piece returns.</p>}
          {!signedIn && (
            <label>
              Email address
              <input
                type="email"
                autoComplete="email"
                maxLength={255}
                required
                value={email}
                onChange={(event) => setEmail(event.currentTarget.value)}
              />
            </label>
          )}
          {signedIn && !compact && <p>We&apos;ll email the verified address on your account.</p>}
          <button className="primary-link" type="submit" disabled={busy}>
            {busy ? "Saving..." : "Notify me"}
          </button>
          <p className="form-message" role="status">{message}</p>
        </form>
      )}
    </div>
  );
}
