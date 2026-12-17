import type { DatabaseBatchStatement } from "@/lib/db/d1/client";
import { hashOwnershipClaimCode } from "./claims";

type ClaimCodeDatabase = {
  batch(statements: DatabaseBatchStatement[]): Promise<number[]>;
};

export type GeneratedClaimCode = {
  id: string;
  product_item_id: string;
  code: string;
  expires_at: string;
};

export async function issueOwnershipClaimCode(
  database: ClaimCodeDatabase,
  productItemId: string,
  orderId: string,
  actorUserId: string,
): Promise<GeneratedClaimCode> {
  const randomBytes = new Uint8Array(20);
  crypto.getRandomValues(randomBytes);
  const code = Array.from(randomBytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("").toUpperCase();
  const codeHash = await hashOwnershipClaimCode(code);
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const changes = await database.batch([
    {
      query: `
        UPDATE ownership_claim_codes
        SET status = 'expired', updated_at = datetime('now')
        WHERE product_item_id = ? AND status = 'active'
          AND datetime(expires_at) <= datetime('now')
      `,
      params: [productItemId],
    },
    {
      query: `
        INSERT INTO ownership_claim_codes
          (id, product_item_id, code_hash, status, expires_at)
        SELECT ?, pi.id, ?, 'active', ?
        FROM product_items pi
        WHERE pi.id = ?
          AND pi.status != 'retired'
          AND EXISTS (
            SELECT 1
            FROM nfc_tags nt
            WHERE nt.product_item_id = pi.id
              AND nt.chip_uid IS NOT NULL
              AND nt.provisioning_status IN ('provisioned', 'qa_passed')
          )
          AND EXISTS (
            SELECT 1
            FROM order_items oi
            JOIN orders o ON o.id = oi.order_id
            JOIN payments p ON p.order_id = o.id AND p.status = 'approved'
            WHERE oi.product_item_id = pi.id
              AND o.id = ?
              AND o.status IN ('paid', 'processing', 'shipped', 'delivered')
              AND o.payment_status = 'approved'
              AND NOT EXISTS (SELECT 1 FROM checkout_unsettled_cod pending WHERE pending.order_id=o.id)
          )
          AND NOT EXISTS (
            SELECT 1 FROM ownerships existing
            WHERE existing.product_item_id = pi.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM ownership_claim_codes active
            WHERE active.product_item_id = pi.id
              AND active.status = 'active'
          )
      `,
      params: [id, codeHash, expiresAt, productItemId, orderId],
    },
    {
      query: `
        INSERT INTO audit_logs (id, actor_user_id, entity_type, entity_id, action, after_json)
        SELECT ?, ?, 'product_item', product_item_id, 'ownership_claim_code_issued', ?
        FROM ownership_claim_codes WHERE id = ?
      `,
      params: [crypto.randomUUID(), actorUserId, JSON.stringify({ orderId }), id],
    },
  ]);

  if (changes[1] !== 1) {
    throw new Error(
      "A claim code can only be issued for an unclaimed NFC-linked item from an approved order.",
    );
  }

  return { id, product_item_id: productItemId, code, expires_at: expiresAt };
}
