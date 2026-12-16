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
): Promise<"approved" | "already-reviewed" | "mismatch" | "duplicate-transaction" | "proof-required"> {
  if (order.status !== "pending" || order.payment_status !== "pending") return "already-reviewed";
  if (Number(order.amount) !== input.amount || order.payment_note !== input.note) return "mismatch";

  const [record] = await db`SELECT delivery_city FROM checkout_orders WHERE order_id=${order.id}`;
  if (record?.delivery_city != null) {
    const [proof] = await db`SELECT 1 FROM checkout_payment_proofs WHERE order_id=${order.id}`;
    if (!proof) return "proof-required";
  }

  try {
    const [verified] = await db.batch([
      {
        query: `UPDATE checkout_orders SET verified_transaction=?, delivery_fee=?
                WHERE order_id=? AND verified_transaction IS NULL AND EXISTS (
                  SELECT 1 FROM orders WHERE id=? AND status='pending' AND payment_status='pending'
                )`,
        params: [input.transaction, input.deliveryFee, order.id, order.id],
      },
      { query: "UPDATE orders SET status='paid', payment_status='approved', courier=?, tracking_number=? WHERE id=? AND changes()=1", params: [input.courier || null, input.tracking || null, order.id] },
      { query: "UPDATE payments SET status='approved', reviewed_by=?, reviewed_at=datetime('now') WHERE order_id=? AND changes()=1", params: [adminId, order.id] },
      { query: "INSERT INTO audit_logs (id,actor_user_id,entity_type,entity_id,action) SELECT ?,?,'order',?,'payment_approved' WHERE changes()=1", params: [crypto.randomUUID(), adminId, order.id] },
      { query: "UPDATE product_items SET status='sold', updated_at=datetime('now') WHERE status='reserved' AND changes()=1 AND id IN (SELECT product_item_id FROM order_items WHERE order_id=?)", params: [order.id] },
    ]);
    return verified === 1 ? "approved" : "already-reviewed";
  } catch (error) {
    if (error instanceof Error && /checkout_orders\.verified_transaction/.test(error.message)) {
      return "duplicate-transaction";
    }
    throw error;
  }
}
