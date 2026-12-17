import type { CheckoutDatabase } from "./placement";

export async function getCodSettlementDetails(db: CheckoutDatabase, orderId: string) {
  const [row] = await db`
    SELECT o.status, o.payment_status, c.balance_due, c.delivery_fee,
      s.merchandise_amount, s.shipping_amount, s.recorded_at
    FROM orders o JOIN checkout_orders c ON c.order_id=o.id
    JOIN payments p ON p.order_id=o.id AND p.method='cod'
    LEFT JOIN checkout_cod_settlements s ON s.order_id=o.id
    WHERE o.id=${orderId}
  `;
  if (!row) return null;
  return { status: String(row.status), approved: row.payment_status === "approved",
    balanceDue: Math.max(0, Number(row.balance_due) - Number(row.merchandise_amount ?? 0)),
    shippingDue: Math.max(0, Number(row.delivery_fee) - Number(row.shipping_amount ?? 0)),
    recordedAt: row.recorded_at == null ? null : String(row.recorded_at) };
}

export async function recordCodSettlement(db: CheckoutDatabase, input: {
  orderId: string; merchandise: number; shipping: number; reference: string; actor: string;
}): Promise<boolean> {
  const [inserted] = await db.batch([
    {
      query: `INSERT INTO checkout_cod_settlements
          (order_id, receipt_reference, merchandise_amount, shipping_amount, recorded_by)
        SELECT o.id, ?, ?, ?, ? FROM orders o
        JOIN checkout_orders c ON c.order_id=o.id
        JOIN payments p ON p.order_id=o.id AND p.method='cod' AND p.status='approved'
        WHERE o.id=? AND o.status IN ('shipped','delivered') AND o.payment_status='approved'
          AND c.verified_transaction IS NOT NULL AND c.balance_due > 0
          AND c.balance_due = ? AND o.total_amount-p.amount=c.balance_due AND c.delivery_fee >= ?
        ON CONFLICT DO NOTHING`,
      params: [input.reference, input.merchandise, input.shipping, input.actor, input.orderId, input.merchandise, input.shipping],
    },
    {
      query: `INSERT INTO audit_logs (id, actor_user_id, entity_type, entity_id, action)
        SELECT ?, ?, 'order', ?, 'cod_settlement_recorded' WHERE changes()=1`,
      params: [crypto.randomUUID(), input.actor, input.orderId],
    },
  ]);
  return inserted === 1;
}
