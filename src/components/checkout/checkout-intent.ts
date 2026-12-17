import type { CartLine } from "./cart-storage";

// Only an opaque request ID and cart coordinates live in this tab. Never persist
// delivery fields, payment instructions, proof bytes or an authorization token.
export type CheckoutIntent = { id: string; cart: string };
export function cartKey(cart: CartLine[]) {
  return JSON.stringify(cart.map(({ productId, variantId, quantity }) => [productId, variantId, quantity]));
}

const key = (customerId: string) => `gp-checkout-v1:${customerId}`;

export function rememberIntent(customerId: string, intent: CheckoutIntent) {
  try { sessionStorage.setItem(key(customerId), JSON.stringify(intent)); }
  catch { /* Keep the in-memory ID for retries when tab storage is disabled. */ }
}

export function readIntent(customerId: string, cart: CartLine[]): CheckoutIntent | null {
  try {
    const intent = JSON.parse(sessionStorage.getItem(key(customerId)) ?? "null");
    if (typeof intent?.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(intent.id)) return null;
    return intent.cart === cartKey(cart) ? intent : null;
  } catch { return null; }
}
