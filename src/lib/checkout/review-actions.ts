import type { CheckoutDatabase } from "./placement";

type PendingPayment = {
  id: string;
  status: string;
  payment_status: string;
  amount: number;
  payment_note: string;
};

type ApprovalInput = {
  amount: number;
  note: string;
  transaction: string;
  deliveryFee: number;
  courier: string;
  tracking: string;
  proofRevision?: number;
};

export async function cancelCheckoutOrder(
  db: CheckoutDatabase,
  orderId: string,
  adminId: string,
  reason: string,
): Promise<boolean> {
  const [updated] = await db.batch([
    { query: "UPDATE orders SET status='cancelled', payment_status='rejected' WHERE id=? AND status='pending' AND payment_status='pending'", params: [orderId] },
    { query: "UPDATE payments SET status='rejected', reviewed_by=?, reviewed_at=datetime('now'), admin_notes=? WHERE order_id=? AND changes()=1", params: [adminId, reason, orderId] },
    { query: "INSERT INTO audit_logs (id,actor_user_id,entity_type,entity_id,action) SELECT ?,?,'order',?,'payment_cancelled' WHERE changes()=1", params: [crypto.randomUUID(), adminId, orderId] },
  ]);
  return updated === 1;
}

export async function approveCheckoutPayment(
  db: CheckoutDatabase,
  order: PendingPayment,
  adminId: string,
  input: ApprovalInput,
): Promise<"approved" | "already-reviewed" | "mismatch" | "duplicate-transaction" | "proof-required" | "proof-changed"> {
  if (order.status !== "pending" || order.payment_status !== "pending") return "already-reviewed";
  if (Number(order.amount) !== input.amount || order.payment_note !== input.note) return "mismatch";

  const [record] = await db`
    SELECT checkout.delivery_city, proof.revision, proof.replacement_requested_at
    FROM checkout_orders checkout
    LEFT JOIN checkout_payment_proofs proof ON proof.order_id=checkout.order_id
    WHERE checkout.order_id=${order.id}
  `;
  if (!record) return "already-reviewed";
  if (record.delivery_city != null && record.revision == null) return "proof-required";
  if (record.replacement_requested_at != null || (record.revision ?? null) !== (input.proofRevision ?? null)) return "proof-changed";

  try {
    const [verified] = await db.batch([
      {
        query: `UPDATE checkout_orders SET verified_transaction=?, delivery_fee=?
                WHERE order_id=? AND verified_transaction IS NULL AND EXISTS (
                  SELECT 1 FROM orders WHERE id=? AND status='pending' AND payment_status='pending'
                ) AND NOT EXISTS (
                  SELECT 1 FROM checkout_payment_proofs proof
                  WHERE proof.order_id=checkout_orders.order_id
                    AND (proof.replacement_requested_at IS NOT NULL OR proof.revision IS NOT ?)
                ) AND (delivery_city IS NULL AND ? IS NULL OR EXISTS (
                  SELECT 1 FROM checkout_payment_proofs proof WHERE proof.order_id=checkout_orders.order_id AND proof.revision=?
                ))`,
        params: [input.transaction, input.deliveryFee, order.id, order.id, input.proofRevision ?? null, input.proofRevision ?? null, input.proofRevision ?? null],
      },
      { query: "UPDATE orders SET status='paid', payment_status='approved', courier=?, tracking_number=? WHERE id=? AND changes()=1", params: [input.courier || null, input.tracking || null, order.id] },
      { query: "UPDATE payments SET status='approved', reviewed_by=?, reviewed_at=datetime('now') WHERE order_id=? AND changes()=1", params: [adminId, order.id] },
      { query: "INSERT INTO audit_logs (id,actor_user_id,entity_type,entity_id,action) SELECT ?,?,'order',?,'payment_approved' WHERE changes()=1", params: [crypto.randomUUID(), adminId, order.id] },
      { query: "UPDATE product_items SET status='sold', updated_at=datetime('now') WHERE status='reserved' AND changes()=1 AND id IN (SELECT product_item_id FROM order_items WHERE order_id=?)", params: [order.id] },
    ]);
    if (verified === 1) return "approved";
    const [latest] = await db`SELECT status, payment_status FROM orders WHERE id=${order.id}`;
    return latest?.status === "pending" && latest.payment_status === "pending" ? "proof-changed" : "already-reviewed";
  } catch (error) {
    if (error instanceof Error && /checkout_orders\.verified_transaction/.test(error.message)) {
      return "duplicate-transaction";
    }
    throw error;
  }
}
