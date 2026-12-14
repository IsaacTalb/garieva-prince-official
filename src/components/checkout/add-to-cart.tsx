"use client";

import Link from "next/link";
import { useState } from "react";
import { readCart, writeCart } from "./cart-storage";

type Variant = { id: string; size: string | null; colorName: string | null; stock: number; price: number };

export function AddToCart({ id, name, stock, price, variants, compact = false }: {
  id: string; name: string; stock: number; price: number; variants: Variant[]; compact?: boolean;
}) {
  const [variantId, setVariant] = useState(variants.find((variant) => variant.stock > 0)?.id ?? "");
  const [message, setMessage] = useState("");
  const variant = variants.find((item) => item.id === variantId);
  const available = variants.length ? Boolean(variant && variant.stock > 0) : stock > 0;
  const unitPrice = variant?.price ?? price;

  function add() {
    const cart = readCart();
    const current = cart.find((item) => item.productId === id && item.variantId === (variant?.id ?? null));
    if (cart.reduce((total, item) => total + item.quantity, 0) >= 20 || (current?.quantity ?? 0) >= (variant?.stock ?? stock)) {
      setMessage("Your cart has reached the available quantity.");
      return;
    }
    if (current) current.quantity++;
    else cart.push({
      productId: id, variantId: variant?.id ?? null, name,
      variant: [variant?.colorName, variant?.size].filter(Boolean).join(" / "),
      price: unitPrice, quantity: 1,
    });
    try {
      writeCart(cart);
      setMessage("Added to your cart.");
    } catch {
      setMessage("This browser could not save your cart.");
    }
  }

  return <div className={compact ? undefined : "content-card checkout-form"}>
    {!compact && <p>{unitPrice.toLocaleString("en-US")} MMK</p>}
    {!compact && variants.length > 0 && <label>Size and colour
      <select value={variantId} onChange={(event) => setVariant(event.currentTarget.value)}>
        <option value="" disabled>Select an option</option>
        {variants.map((item) => <option key={item.id} value={item.id} disabled={item.stock <= 0}>
          {[item.colorName, item.size].filter(Boolean).join(" / ") || "Standard"}{item.stock <= 0 ? " · Sold out" : ""}
        </option>)}
      </select>
    </label>}
    <div className="form-actions">
      <button className="primary-link" type="button" onClick={add} disabled={!available}>{compact ? "Add to bag" : "Add to cart"}</button>
      {!compact && <Link className="outline-button" href="/cart">View cart</Link>}
    </div>
    {message && <p role="status">{message}</p>}
  </div>;
}
