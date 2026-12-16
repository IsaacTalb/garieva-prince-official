import type { CheckoutDatabase } from "./placement";
import { proofImageExtensions, type PaymentProofMime, type ProofReplacementReason } from "./proof-image";

export async function getOwnedCheckoutProofOrder(db: CheckoutDatabase, orderId: string, userId: string) {
  const [row] = await db`
    SELECT o.status, o.payment_status, proof.submitted_at, proof.revision, proof.replacement_requested_at FROM orders o
    JOIN checkout_orders checkout ON checkout.order_id=o.id
    LEFT JOIN checkout_payment_proofs proof ON proof.order_id=o.id
    WHERE o.id=${orderId} AND o.user_id=${userId}
  `;
  return row ?? null;
}

export async function getCheckoutProof(db: CheckoutDatabase, orderId: string) {
  const [row] = await db`
    SELECT order_id, object_key, content_type, byte_length, submitted_at, revision, replacement_requested_at FROM checkout_payment_proofs WHERE order_id=${orderId}
  `;
  return row ?? null;
}

export async function requestProofReplacement(
  db: CheckoutDatabase, orderId: string, revision: number, reason: ProofReplacementReason,
) {
  const [changed] = await db.batch([{
    query: `UPDATE checkout_payment_proofs
            SET replacement_requested_at=?, replacement_reason=?
            WHERE order_id=? AND revision=? AND replacement_requested_at IS NULL
              AND EXISTS (SELECT 1 FROM orders WHERE id=? AND status='pending' AND payment_status='pending')`,
    params: [new Date().toISOString(), reason, orderId, revision, orderId],
  }]);
  return changed === 1;
}

export type PaymentProofStorage = {
  put(key: string, type: PaymentProofMime, data: Uint8Array): Promise<void>;
  remove(key: string): Promise<void>;
};

export async function saveOwnedCheckoutProof(input: {
  db: CheckoutDatabase; storage: PaymentProofStorage; orderId: string; userId: string;
  contentType: PaymentProofMime; bytes: Uint8Array; revision?: number;
}) {
  const { db, storage, orderId, userId, contentType, bytes, revision } = input;
  const prior = await getOwnedCheckoutProofOrder(db, orderId, userId);
  if (prior?.submitted_at && !prior.replacement_requested_at) return String(prior.submitted_at);
  if (prior?.replacement_requested_at && prior.revision !== revision) return null;
  if (prior?.status !== "pending" || prior.payment_status !== "pending") return null;
  const key = `checkout-proofs/${orderId}/${crypto.randomUUID()}.${proofImageExtensions[contentType]}`;
  const timestamp = new Date().toISOString();
  await storage.put(key, contentType, bytes);
  try {
    if (prior.replacement_requested_at && revision != null) {
      const [archived, replaced] = await db.batch([{
        query: `INSERT INTO checkout_payment_proof_history
                  (order_id, revision, object_key, content_type, byte_length, submitted_at, replacement_requested_at, replacement_reason)
                SELECT proof.order_id, proof.revision, proof.object_key, proof.content_type, proof.byte_length,
                       proof.submitted_at, proof.replacement_requested_at, proof.replacement_reason
                FROM checkout_payment_proofs proof JOIN orders o ON o.id=proof.order_id
                WHERE proof.order_id=? AND proof.revision=? AND proof.replacement_requested_at IS NOT NULL
                  AND o.user_id=? AND o.status='pending' AND o.payment_status='pending'`,
        params: [orderId, revision, userId],
      }, {
        query: `UPDATE checkout_payment_proofs SET object_key=?, content_type=?, byte_length=?, submitted_at=?,
                 revision=revision+1, replacement_requested_at=NULL, replacement_reason=NULL
                WHERE order_id=? AND revision=? AND changes()=1`,
        params: [key, contentType, bytes.byteLength, timestamp, orderId, revision],
      }]);
      if (archived === 1 && replaced === 1) return timestamp;
    } else {
      const [saved] = await db.batch([{
        query: `INSERT INTO checkout_payment_proofs (order_id, object_key, content_type, byte_length, submitted_at)
                SELECT o.id, ?, ?, ?, ? FROM orders o JOIN checkout_orders checkout ON checkout.order_id=o.id
                WHERE o.id=? AND o.user_id=? AND o.status='pending' AND o.payment_status='pending'
                ON CONFLICT (order_id) DO NOTHING`,
        params: [key, contentType, bytes.byteLength, timestamp, orderId, userId],
      }]);
      if (saved === 1) return timestamp;
    }
  } catch (error) {
    // If the DB connection failed after committing, keep the object rather than
    // risk breaking the saved receipt. Reconcile uncertain objects in operations.
    const current = await getCheckoutProof(db, orderId).catch(() => undefined);
    if (current?.object_key === key) return timestamp;
    const archived = await Promise.resolve(db`SELECT 1 FROM checkout_payment_proof_history WHERE object_key=${key}`)
      .then((rows) => rows.length > 0).catch(() => undefined);
    if (current !== undefined && archived === false) await storage.remove(key).catch(() => {});
    throw error;
  }
  await storage.remove(key).catch(() => {});
  const current = await getOwnedCheckoutProofOrder(db, orderId, userId);
  return current?.submitted_at && !current.replacement_requested_at ? String(current.submitted_at) : null;
}
