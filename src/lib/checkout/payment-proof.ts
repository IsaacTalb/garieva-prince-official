import type { CheckoutDatabase } from "./placement";
import { proofImageExtensions, type PaymentProofMime } from "./proof-image";

export async function getOwnedCheckoutProofOrder(db: CheckoutDatabase, orderId: string, userId: string) {
  const [row] = await db`
    SELECT o.status, o.payment_status, proof.submitted_at FROM orders o
    JOIN checkout_orders checkout ON checkout.order_id=o.id
    LEFT JOIN checkout_payment_proofs proof ON proof.order_id=o.id
    WHERE o.id=${orderId} AND o.user_id=${userId}
  `;
  return row ?? null;
}

export async function getCheckoutProof(db: CheckoutDatabase, orderId: string) {
  const [row] = await db`
    SELECT order_id, object_key, content_type, byte_length, submitted_at FROM checkout_payment_proofs WHERE order_id=${orderId}
  `;
  return row ?? null;
}

export type PaymentProofStorage = {
  put(key: string, type: PaymentProofMime, data: Uint8Array): Promise<void>;
  remove(key: string): Promise<void>;
};

export async function saveOwnedCheckoutProof(input: {
  db: CheckoutDatabase; storage: PaymentProofStorage; orderId: string; userId: string;
  contentType: PaymentProofMime; bytes: Uint8Array;
}) {
  const { db, storage, orderId, userId, contentType, bytes } = input;
  const prior = await getOwnedCheckoutProofOrder(db, orderId, userId);
  if (prior?.submitted_at) return String(prior.submitted_at);
  if (prior?.status !== "pending" || prior.payment_status !== "pending") return null;
  const key = `checkout-proofs/${orderId}/${crypto.randomUUID()}.${proofImageExtensions[contentType]}`;
  const timestamp = new Date().toISOString();
  await storage.put(key, contentType, bytes);
  try {
    const [saved] = await db.batch([{
      query: `INSERT INTO checkout_payment_proofs (order_id, object_key, content_type, byte_length, submitted_at)
              SELECT o.id, ?, ?, ?, ? FROM orders o JOIN checkout_orders checkout ON checkout.order_id=o.id
              WHERE o.id=? AND o.user_id=? AND o.status='pending' AND o.payment_status='pending'
              ON CONFLICT (order_id) DO NOTHING`,
      params: [key, contentType, bytes.byteLength, timestamp, orderId, userId],
    }]);
    if (saved === 1) return timestamp;
  } catch (error) {
    // If the DB connection failed after committing, keep the object rather than
    // risk breaking the saved receipt. Reconcile uncertain objects in operations.
    const current = await getCheckoutProof(db, orderId).catch(() => undefined);
    if (current?.object_key === key) return timestamp;
    if (current !== undefined) await storage.remove(key).catch(() => {});
    throw error;
  }
  await storage.remove(key).catch(() => {});
  const current = await getOwnedCheckoutProofOrder(db, orderId, userId);
  return current?.submitted_at ? String(current.submitted_at) : null;
}
