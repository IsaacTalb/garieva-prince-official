import "server-only";
import { getDatabase } from "@/lib/db/d1/client";
import { generateClaimCode, invalidateClaimCode } from "@/lib/db/d1/ownership_claim_codes";
import { sendOtpEmail } from "@/lib/email/brevo";

export async function getPaymentReview(orderId: string) {
  const db = getDatabase();
  const [table] = await db`SELECT 1 FROM sqlite_master WHERE type='table' AND name='checkout_orders'`;
  if (!table) return null;
  const [order] = await db`
    SELECT o.id, o.order_number, o.customer_email, o.customer_name, o.courier,
           o.tracking_number, o.status, p.status AS payment_status, p.method, p.amount,
           checkout.delivery_address, checkout.delivery_fee, checkout.balance_due,
           checkout.payment_note, checkout.email_state, checkout.verified_transaction
    FROM orders o JOIN checkout_orders checkout ON checkout.order_id=o.id
    JOIN payments p ON p.order_id=o.id WHERE o.id=${orderId}
  `;
  return order ?? null;
}

export async function notifyVerifiedOrder(orderId: string, actorId: string) {
  const db = getDatabase();
  const [locked] = await db`
    UPDATE checkout_orders SET email_state='sending'
    WHERE order_id=${orderId} AND email_state IN ('pending','failed')
      AND EXISTS (SELECT 1 FROM orders WHERE id=${orderId} AND payment_status='approved')
    RETURNING order_id
  `;
  if (!locked) return "unchanged";
  const issued: string[] = [];
  try {
    const order = await getPaymentReview(orderId);
    if (!order) throw new Error("Checkout order missing");
    const items = await db`
      SELECT p.name, v.size, item.serial_number, item.public_id, oi.product_item_id
      FROM order_items oi JOIN products p ON p.id=oi.product_id
      LEFT JOIN product_variants v ON v.id=oi.variant_id
      LEFT JOIN product_items item ON item.id=oi.product_item_id
      WHERE oi.order_id=${orderId} ORDER BY oi.id
    `;
    const lines = [];
    for (const item of items) {
      const label = [item.name, item.size, item.serial_number].filter(Boolean).join(" · ");
      if (!item.product_item_id) {
        lines.push(label);
        continue;
      }
      const claim = await generateClaimCode(String(item.product_item_id), orderId, actorId);
      issued.push(claim.id);
      lines.push(`${label}\nOwnership claim code: ${claim.code} (expires ${claim.expires_at})\nOpen /piece/${encodeURIComponent(String(item.public_id))} while signed in to claim.`);
    }

    const mmk = (amount: unknown) => `${Number(amount).toLocaleString("en-US")} MMK`;
    const text = [
      `Payment verified for Garieva Prince order ${order.order_number}.`,
      ...lines,
      `Delivery fee payable on arrival: ${mmk(order.delivery_fee)}.`,
      `Remaining merchandise balance payable on arrival: ${mmk(order.balance_due)}.`,
      `Courier: ${order.courier || "To be confirmed"}.`,
      `Tracking: ${order.tracking_number || "To be confirmed"}.`,
      `Delivery address: ${order.delivery_address}.`,
    ].join("\n\n");
    const html = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\n", "<br>");
    await sendOtpEmail({
      to: [{ email: String(order.customer_email), name: String(order.customer_name) }],
      subject: `Payment verified · ${order.order_number}`,
      textContent: text,
      htmlContent: `<p>${html}</p>`,
    });
  } catch {
    for (const id of issued) await invalidateClaimCode(id);
    await db`UPDATE checkout_orders SET email_state='failed' WHERE order_id=${orderId}`;
    return "failed";
  }
  await db`UPDATE checkout_orders SET email_state='sent' WHERE order_id=${orderId}`;
  return "sent";
}
