import { CodSettlementForm } from "@/components/admin/cod-settlement-form";
import { getCodSettlementDetails } from "@/lib/checkout/cod-settlement";
import { OrderOwnerCode } from "@/components/admin/order-owner-code";
import { getOrderCodeRecovery } from "@/lib/nfc/order-code-recovery";
import { PaymentReviewForm } from "@/components/admin/payment-review-form";
import { getPaymentReview } from "@/lib/checkout/review";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeliveryChallanAdmin } from "@/components/orders/delivery-challan-admin";
import { PageIntro } from "@/components/shared/page-intro";
import { requireAdminPage } from "@/lib/auth/session";
import { hasAdminCapability } from "@/lib/auth/admin-capabilities";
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
  const admin = await requireAdminPage();
  const canReview = await hasAdminCapability(admin.id, "payment:review");

  const { orderId } = await params;
  const db = getDatabase();
  const challansAvailable = await hasDeliveryChallanStorage(db);
  const order = await getAdminOrder(db, orderId, challansAvailable);
  if (!order) notFound();
  const payment = await getPaymentReview(orderId);
  const cod = payment?.method === "cod" ? await getCodSettlementDetails(db, orderId) : null;
  const canSettle = cod && await hasAdminCapability(admin.id, "cod:settle");
  const recovery = canReview && order.paymentStatus === "approved" ? await getOrderCodeRecovery(db, orderId) : [];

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
            <p>Remaining item balance: {Number(cod?.balanceDue ?? payment.balance_due).toLocaleString("en-US")} MMK</p>
          </div>
          {canReview && payment.proof_submitted_at != null && <div className="content-card">
            <h2>Customer’s payment screenshot</h2>
            <p>{payment.replacement_reason ? "The buyer has been asked to replace this screenshot. Do not reconcile it yet." : "Compare the screenshot with the actual transaction in the merchant bank or wallet before approving."}</p>
            <a className="outline-button" href={`/api/admin/orders/${encodeURIComponent(order.id)}/payment-proof?revision=${String(payment.proof_revision)}`}
              target="_blank" rel="noreferrer">View private screenshot</a>
          </div>}
          {canReview && payment.status !== "cancelled" && <PaymentReviewForm orderId={order.id} amount={Number(payment.amount)}
            note={String(payment.payment_note)} pending={payment.status === "pending"} emailState={String(payment.email_state)}
            awaitingProof={payment.delivery_city != null && payment.proof_submitted_at == null}
            proofRevision={payment.proof_revision != null ? Number(payment.proof_revision) : undefined}
            replacementRequested={payment.replacement_reason != null} />}
        </>}
        {cod?.approved && (cod.balanceDue > 0 || cod.recordedAt) && <section className="content-card" aria-labelledby="cod-collection-title">
          <h2 id="cod-collection-title">COD merchandise collection</h2>
          {cod.recordedAt ? <p>Collection recorded. The merchandise balance is settled. Delivery fee still due: {cod.shippingDue.toLocaleString("en-US")} MMK.</p>
            : <><p>Only the deposit is verified. Record the full merchandise balance before issuing an Owner Code.</p>
              {canSettle && ["shipped","delivered"].includes(cod.status)
                ? <CodSettlementForm orderId={order.id} merchandise={cod.balanceDue} shipping={cod.shippingDue} />
                : <p>The store owner can record this collection after the order ships.</p>}
            </>}
        </section>}
        {recovery.length > 0 && <OrderOwnerCode orderId={order.id} items={recovery} />}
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
