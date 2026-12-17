import type { CheckoutDatabase } from "@/lib/checkout/placement";

export type OrderCodeRecoveryItem = {
  id: string;
  serial: string;
  productName: string;
  state: "active" | "expired" | "not_issued";
};

export async function getOrderCodeRecovery(database: CheckoutDatabase, orderId: string): Promise<OrderCodeRecoveryItem[]> {
  const rows = await database`
    SELECT DISTINCT pi.id, pi.serial_number, p.name,
           CASE
             WHEN EXISTS (
               SELECT 1 FROM ownership_claim_codes c WHERE c.product_item_id = pi.id
                 AND c.status = 'active' AND datetime(c.expires_at) > datetime('now')
             ) THEN 'active'
             WHEN EXISTS (SELECT 1 FROM ownership_claim_codes c WHERE c.product_item_id = pi.id)
               THEN 'expired'
             ELSE 'not_issued'
           END AS state
    FROM orders o
    JOIN order_items oi ON oi.order_id = o.id
    JOIN product_items pi ON pi.id = oi.product_item_id AND pi.product_id = oi.product_id
    JOIN products p ON p.id = pi.product_id
    WHERE o.id = ${orderId} AND o.payment_status = 'approved'
              AND NOT EXISTS (SELECT 1 FROM checkout_unsettled_cod pending WHERE pending.order_id=o.id)
      AND o.status IN ('paid','processing','shipped','delivered') AND pi.status = 'sold'
      AND EXISTS (SELECT 1 FROM payments pay WHERE pay.order_id = o.id AND pay.status = 'approved')
      AND EXISTS (
        SELECT 1 FROM nfc_tags nt WHERE nt.product_item_id = pi.id
          AND nt.chip_uid IS NOT NULL AND nt.provisioning_status IN ('provisioned','qa_passed')
      )
      AND NOT EXISTS (SELECT 1 FROM ownerships owned WHERE owned.product_item_id = pi.id)
    ORDER BY pi.serial_number
  `;
  return rows.map(row => ({
    id: String(row.id), serial: String(row.serial_number), productName: String(row.name),
    state: row.state === "active" || row.state === "expired" ? row.state : "not_issued",
  }));
}
