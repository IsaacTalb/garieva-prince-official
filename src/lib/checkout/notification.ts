import type { CheckoutDatabase } from "./placement";

type ReviewOrder = Record<string, unknown> & {
  customer_email: string;
  customer_name: string;
  order_number: string;
  delivery_address: string;
  delivery_fee: number;
  balance_due: number;
  waiting_for_cod_balance: number;
};

type NotificationInput = {
  to: { email: string; name: string }[];
  subject: string;
  textContent: string;
  htmlContent: string;
};

type NotificationDependencies = {
  database: CheckoutDatabase;
  issueClaimCode: (productItemId: string, orderId: string, actorId: string) => Promise<{
    id: string;
    code: string;
    expires_at: string;
  }>;
  sendEmail: (input: NotificationInput) => Promise<unknown>;
};

export async function notifyVerifiedOrderUsingDatabase(
  orderId: string,
  actorId: string,
  dependencies: NotificationDependencies,
): Promise<"unchanged" | "failed" | "sent"> {
  const { database: db, issueClaimCode, sendEmail } = dependencies;
  const [locked] = await db`
    UPDATE checkout_orders SET email_state='sending'
    WHERE order_id=${orderId} AND email_state IN ('pending','failed')
      AND EXISTS (SELECT 1 FROM orders WHERE id=${orderId} AND payment_status='approved')
    RETURNING order_id
  `;
  if (!locked) return "unchanged";

  const issued: string[] = [];
  const markFailed = async () => {
    await db.batch([
      ...issued.map((id) => ({
        query: "UPDATE ownership_claim_codes SET status='invalidated', updated_at=datetime('now') WHERE id=? AND status='active'",
        params: [id],
      })),
      { query: "UPDATE checkout_orders SET email_state='failed' WHERE order_id=? AND email_state='sending'", params: [orderId] },
    ]);
  };

  try {
    const [order] = await db`
      SELECT o.id, o.order_number, o.customer_email, o.customer_name, o.courier,
             o.tracking_number, o.status, p.status AS payment_status, p.method, p.amount,
             checkout.delivery_address,
             MAX(0,checkout.delivery_fee-COALESCE(cash.shipping_amount,0)) AS delivery_fee,
             MAX(0,checkout.balance_due-COALESCE(cash.merchandise_amount,0)) AS balance_due,
             checkout.payment_note, checkout.email_state, checkout.verified_transaction,
             EXISTS (SELECT 1 FROM checkout_unsettled_cod pending WHERE pending.order_id=o.id) AS waiting_for_cod_balance
      FROM orders o JOIN checkout_orders checkout ON checkout.order_id=o.id
      JOIN payments p ON p.order_id=o.id
      LEFT JOIN checkout_cod_settlements cash ON cash.order_id=o.id WHERE o.id=${orderId}
    ` as ReviewOrder[];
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
      if (!item.product_item_id || Number(order.waiting_for_cod_balance) === 1) {
        lines.push(label);
        continue;
      }
      const claim = await issueClaimCode(String(item.product_item_id), orderId, actorId);
      issued.push(claim.id);
      lines.push(`${label}\nOwnership claim code: ${claim.code} (expires ${claim.expires_at})\nOpen /piece/${encodeURIComponent(String(item.public_id))} while signed in to claim.`);
    }

    const mmk = (amount: unknown) => `${Number(amount).toLocaleString("en-US")} MMK`;
    const awaitingBalance = Number(order.waiting_for_cod_balance) === 1;
    const text = [
      `${awaitingBalance ? "COD deposit verified" : "Payment verified"} for Garieva Prince order ${order.order_number}.`,
      ...lines,
      ...(awaitingBalance ? ["For eligible garments, GP can send your Owner Code after confirming full merchandise payment."] : []),
      `Delivery fee payable on arrival: ${mmk(order.delivery_fee)}.`,
      `Remaining merchandise balance payable on arrival: ${mmk(order.balance_due)}.`,
      `Courier: ${order.courier || "To be confirmed"}.`,
      `Tracking: ${order.tracking_number || "To be confirmed"}.`,
      `Delivery address: ${order.delivery_address}.`,
    ].join("\n\n");
    const html = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\n", "<br>");
    try {
      await sendEmail({
        to: [{ email: order.customer_email, name: order.customer_name }],
        subject: `${awaitingBalance ? "COD deposit verified" : "Payment verified"} · ${order.order_number}`,
        textContent: text,
        htmlContent: `<p>${html}</p>`,
      });
    } catch {
      await markFailed();
      return "failed";
    }
  } catch (error) {
    await markFailed();
    throw error;
  }

  const [sent] = await db`
    UPDATE checkout_orders SET email_state='sent'
    WHERE order_id=${orderId} AND email_state='sending'
    RETURNING order_id
  `;
  if (!sent) throw new Error("The checkout confirmation state changed before it was saved.");
  return "sent";
}
