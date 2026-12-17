import { getCodSettlementDetails } from "@/lib/checkout/cod-settlement";
import { PaymentInstructions } from "@/components/checkout/checkout-flow";
import { getCheckoutPayment } from "@/lib/checkout/orders";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountNavigation } from "@/components/account/account-navigation";
import { PageIntro } from "@/components/shared/page-intro";
import { requirePageUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { getCustomerOrder } from "@/lib/orders/delivery-challan";

export const dynamic = "force-dynamic";
export const metadata = { title: "Order details" };

export default async function AccountOrderDetailPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const user = await requirePageUser();
  const { orderId } = await params;
  const db = getDatabase();
  const order = await getCustomerOrder(db, orderId, user.id);
  if (!order) notFound();

  const [paymentTable] = await db`SELECT 1 FROM sqlite_master WHERE name='checkout_orders' AND type='table'`;
  const payment = paymentTable && order.paymentStatus === "pending" && order.status === "pending"
    ? await getCheckoutPayment(orderId, user.id) : null;
  const cod = !payment && order.paymentStatus === "approved" ? await getCodSettlementDetails(db, order.id) : null;
  const shipped = ["shipped", "delivered"].includes(order.status);

  return (
    <>
      <PageIntro eyebrow="Your account" title={`Order ${order.orderNumber}`}>
        <p>Review payment, shipment, and delivery-document details.</p>
      </PageIntro>
      <section className="page-content">
        <AccountNavigation active="orders" />
        <article className="content-card order-detail-card">
          <p className="eyebrow">{shipped ? "Order shipped" : order.status.replaceAll("_", " ")}</p>
          <h2>{order.orderNumber}</h2>
          <dl className="order-detail-facts">
            <div><dt>Payment</dt><dd>{order.paymentStatus}</dd></div>
            <div><dt>Total</dt><dd>{order.totalAmount.toLocaleString("en-US")} MMK</dd></div>
            <div><dt>Courier</dt><dd>{order.courier ?? "Not available"}</dd></div>
            <div><dt>Tracking number</dt><dd>{order.trackingNumber ?? "Not available"}</dd></div>
          </dl>
          {cod && <p>{cod.balanceDue > 0 ? `Deposit approved. ${cod.balanceDue.toLocaleString("en-US")} MMK in merchandise remains due. Digital ownership unlocks after full payment.` : "Merchandise balance settled."}</p>}
          {shipped && order.hasDeliveryChallan ? (
            <div className="delivery-challan-customer">
              <h3>Delivery document</h3>
              <Link
                className="primary-link"
                href={`/api/account/orders/${encodeURIComponent(order.id)}/delivery-challan`}
                rel="noreferrer"
                target="_blank"
              >
                View challan
              </Link>
            </div>
          ) : null}
          <Link className="text-link" href="/account/orders">
            Back to order history
          </Link>
        </article>
        {payment && <PaymentInstructions key={`${String(payment.proof_revision)}:${String(payment.replacement_reason)}`} receipt={{
          id: String(payment.id), order_number: String(payment.order_number), total_amount: Number(payment.total_amount),
          amount: Number(payment.amount), delivery_fee: Number(payment.delivery_fee), balance_due: Number(payment.balance_due), payment_note: String(payment.payment_note),
          proof_submitted_at: typeof payment.proof_submitted_at === "string" ? payment.proof_submitted_at : null,
          proof_revision: payment.proof_revision != null ? Number(payment.proof_revision) : null,
          replacement_reason: typeof payment.replacement_reason === "string" ? payment.replacement_reason : null,
        }} />}
      </section>
    </>
  );
}
