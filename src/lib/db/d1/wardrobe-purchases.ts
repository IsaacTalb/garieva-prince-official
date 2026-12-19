import "server-only";
type WardrobeReader = (query: TemplateStringsArray, ...params: string[]) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>;

export type WardrobePurchase = {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  productSlug: string;
  productVisible: boolean;
  publicId: string | null;
  hasActiveClaimCode: boolean;
  claimServiceAvailable: boolean;
  awaitingCodBalance: boolean;
  color: string | null;
  size: string | null;
  purchasedAt: string;
  quantity: number;
};

/** Private order history projection, not proof of ownership and never written to ownerships. */
export async function getWardrobePurchases(db: WardrobeReader, userId: string): Promise<WardrobePurchase[]> {
  const rows = await db`
    SELECT oi.id, o.id AS order_id, p.id AS product_id, p.name AS product_name, p.slug AS product_slug,
           p.is_active, pv.color_name, pv.size, COALESCE(pay.reviewed_at, o.created_at) AS purchased_at,
           oi.quantity - CASE WHEN EXISTS (
             SELECT 1 FROM ownerships WHERE product_item_id = pi.id
           ) THEN 1 ELSE 0 END AS unclaimed_quantity,
           EXISTS (SELECT 1 FROM payments cod WHERE cod.order_id=o.id AND cod.method='cod') AS cod_order,
           CASE WHEN pi.status = 'sold' AND nt.chip_uid IS NOT NULL
             AND nt.provisioning_status IN ('provisioned','qa_passed')
             AND NOT EXISTS (SELECT 1 FROM ownerships WHERE product_item_id = pi.id)
             THEN pi.public_id END AS claim_id,
           EXISTS (
             SELECT 1 FROM ownership_claim_codes code WHERE code.product_item_id = pi.id
               AND code.status = 'active' AND datetime(code.expires_at) > datetime('now')
           ) AS active_claim_code
    FROM orders o
    JOIN order_items oi ON oi.order_id = o.id
    JOIN products p ON p.id = oi.product_id
    LEFT JOIN product_variants pv ON pv.id = oi.variant_id AND pv.product_id = p.id
    LEFT JOIN product_items pi ON pi.id = oi.product_item_id AND pi.product_id = p.id
    LEFT JOIN nfc_tags nt ON nt.product_item_id = pi.id
    LEFT JOIN payments pay ON pay.order_id = o.id AND pay.status = 'approved'
    WHERE o.user_id = ${userId} AND o.payment_status = 'approved'
      AND o.status IN ('paid','processing','shipped','delivered')
    ORDER BY purchased_at DESC, oi.id
  `;
  const unclaimed = rows.filter((row) => Number(row.unclaimed_quantity) > 0);
  if (!unclaimed.length) return [];

  // Reading the wardrobe must not require the settlement migration. Claim operations
  // still require its schema, so do not advertise claiming from a partially rolled-out DB.
  const [schema] = await db`
    SELECT (EXISTS (SELECT 1 FROM sqlite_master WHERE type='view' AND name='checkout_unsettled_cod')
      AND EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name='checkout_cod_settlements')
      AND EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name='checkout_orders')) AS ready
  `;
  const claimServiceAvailable = Number(schema?.ready) === 1;
  const outstanding = claimServiceAvailable && unclaimed.some((row) => Number(row.cod_order) === 1)
    ? new Set((await db`
        SELECT pending.order_id FROM checkout_unsettled_cod pending
        JOIN orders o ON o.id=pending.order_id WHERE o.user_id=${userId}
      `).map((row) => String(row.order_id)))
    : new Set<string>();

  return unclaimed.map((row) => {
    const awaitingCodBalance = claimServiceAvailable ? outstanding.has(String(row.order_id)) : Number(row.cod_order) === 1;
    const claimId = claimServiceAvailable && !awaitingCodBalance ? row.claim_id : null;
    return {
      id: String(row.id), orderId: String(row.order_id), productId: String(row.product_id),
      productName: String(row.product_name), productSlug: String(row.product_slug), productVisible: Number(row.is_active) === 1,
      claimServiceAvailable, awaitingCodBalance,
      hasActiveClaimCode: claimId != null && Number(row.active_claim_code) === 1,
      publicId: claimId == null ? null : String(claimId), color: row.color_name == null ? null : String(row.color_name),
      size: row.size == null ? null : String(row.size), purchasedAt: String(row.purchased_at), quantity: Number(row.unclaimed_quantity),
    };
  });
}
