import { PaymentReviewForm } from "@/components/admin/payment-review-form";
import { getPaymentReview } from "@/lib/checkout/review";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeliveryChallanAdmin } from "@/components/orders/delivery-challan-admin";
import { PageIntro } from "@/components/shared/page-intro";
import { requireAdminPage } from "@/lib/auth/session";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { getDatabase, isDatabaseConfigured } from "@/lib/db/d1/client";
import { getAdminOrder, hasDeliveryChallanStorage } from "@/lib/orders/delivery-challan";

export const dynamic = "force-dynamic";
export const metadata = { title: "Manage order" };

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  if (!isCustomAuthConfigured() || !isDatabaseConfigured()) return null;
  await requireAdminPage();

  const { orderId } = await params;
  const db = getDatabase();
  const challansAvailable = await hasDeliveryChallanStorage(db);
  const order = await getAdminOrder(db, orderId, challansAvailable);
  if (!order) notFound();
  const payment = await getPaymentReview(orderId);

  const canShip =
    order.paymentStatus === "approved" &&
    ["paid", "processing", "shipped"].includes(order.status);

  return (
    <>
      <PageIntro eyebrow="Order operations" title={`Order ${order.orderNumber}`}>
        <p>Update courier and tracking information and securely attach the delivery challan.</p>
      </PageIntro>
      <section className="page-content order-detail-layout">
        <article className="content-card">
          <p className="eyebrow">{order.status.replaceAll("_", " ")}</p>
          <h2>{order.customerName}</h2>
          <dl className="order-detail-facts">
            <div><dt>Email</dt><dd>{order.customerEmail}</dd></div>
            <div><dt>Phone</dt><dd>{order.customerPhone}</dd></div>
            <div><dt>Payment status</dt><dd>{order.paymentStatus}</dd></div>
            <div><dt>Total</dt><dd>{order.totalAmount.toLocaleString("en-US")} MMK</dd></div>
            <div><dt>Courier</dt><dd>{order.courier ?? "Not entered"}</dd></div>
            <div><dt>Tracking number</dt><dd>{order.trackingNumber ?? "Not entered"}</dd></div>
          </dl>
        </article>
        {payment && <>
          <div className="content-card">
            <h2>Delivery information</h2>
            <p>{String(payment.delivery_address)}</p>
            <p>Method: {payment.method === "cod" ? "Cash on delivery deposit" : "MMQR full payment"}</p>
            <p>Remaining item balance: {Number(payment.balance_due).toLocaleString("en-US")} MMK</p>
          </div>
          {payment.status !== "cancelled" && <PaymentReviewForm orderId={order.id} amount={Number(payment.amount)}
            note={String(payment.payment_note)} pending={payment.status === "pending"} emailState={String(payment.email_state)} />}
        </>}
        {challansAvailable ? <DeliveryChallanAdmin
          canShip={canShip}
          courier={order.courier}
          document={order.deliveryChallan}
          orderId={order.id}
          trackingNumber={order.trackingNumber}
        /> : <p>Apply D1 migration 0010 to manage delivery challans.</p>}
        <Link className="text-link" href="/admin/orders">
          Back to orders
        </Link>
      </section>
    </>
  );
}
