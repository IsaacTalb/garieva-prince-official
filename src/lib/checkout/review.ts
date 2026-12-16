import "server-only";
import { getDatabase } from "@/lib/db/d1/client";
import { generateClaimCode } from "@/lib/db/d1/ownership_claim_codes";
import { sendOtpEmail } from "@/lib/email/brevo";
import { notifyVerifiedOrderUsingDatabase } from "./notification";

export async function getPaymentReview(orderId: string) {
  const db = getDatabase();
  const [table] = await db`SELECT 1 FROM sqlite_master WHERE type='table' AND name='checkout_orders'`;
  if (!table) return null;
  const [order] = await db`
    SELECT o.id, o.order_number, o.customer_email, o.customer_name, o.courier,
           o.tracking_number, o.status, p.status AS payment_status, p.method, p.amount,
           checkout.delivery_address, checkout.delivery_fee, checkout.balance_due,
           checkout.payment_note, checkout.email_state, checkout.verified_transaction,
           checkout.delivery_city, proof.submitted_at AS proof_submitted_at, proof.revision AS proof_revision, proof.replacement_reason
    FROM orders o JOIN checkout_orders checkout ON checkout.order_id=o.id
    JOIN payments p ON p.order_id=o.id
    LEFT JOIN checkout_payment_proofs proof ON proof.order_id=o.id
    WHERE o.id=${orderId}
  `;
  return order ?? null;
}

export async function notifyVerifiedOrder(orderId: string, actorId: string) {
  return notifyVerifiedOrderUsingDatabase(orderId, actorId, {
    database: getDatabase(),
    issueClaimCode: generateClaimCode,
    sendEmail: sendOtpEmail,
  });
}
