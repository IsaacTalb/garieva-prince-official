import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { PageIntro } from "@/components/shared/page-intro";
import { requireAdminPage } from "@/lib/auth/session";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { getDatabase, isDatabaseConfigured } from "@/lib/db/d1/client";
import { getAdminOrders, hasDeliveryChallanStorage } from "@/lib/orders/delivery-challan";

export const dynamic = "force-dynamic";
export const metadata = { title: "Orders" };

export default async function AdminOrdersPage() {
  if (!isCustomAuthConfigured() || !isDatabaseConfigured()) return null;
  await requireAdminPage();

  const db = getDatabase();
  const challansAvailable = await hasDeliveryChallanStorage(db);
  const orders = await getAdminOrders(db, challansAvailable);

  return (
    <>
      <PageIntro eyebrow="Garieva Prince operations" title="Orders">
        <p>Review order status, courier details, and delivery challans.</p>
      </PageIntro>
      <section className="page-content">
        {!challansAvailable && <p>Orders are available. Apply D1 migration 0010 to manage delivery challans.</p>}
        {orders.length === 0 ? (
          <div className="content-card">
            <EmptyState
              title="No orders yet."
              description="Customer orders will appear here."
            />
          </div>
        ) : (
          <div className="account-record-list">
            {orders.map((order) => (
              <article className="content-card account-record" key={order.id}>
                <div>
                  <p className="eyebrow">Order {order.orderNumber}</p>
                  <h2>{order.status.replaceAll("_", " ")}</h2>
                  <p>{order.customerName} · {order.customerEmail}</p>
                </div>
                <dl>
                  <div><dt>Payment</dt><dd>{order.paymentStatus}</dd></div>
                  <div><dt>Total</dt><dd>{order.totalAmount.toLocaleString("en-US")} MMK</dd></div>
                  <div><dt>Courier</dt><dd>{order.courier ?? "Not entered"}</dd></div>
                  <div><dt>Tracking</dt><dd>{order.trackingNumber ?? "Not entered"}</dd></div>
                  <div><dt>Delivery challan</dt><dd>{!challansAvailable ? "Unavailable" : order.hasDeliveryChallan ? "Uploaded" : "Not uploaded"}</dd></div>
                </dl>
                <Link
                  className="outline-button"
                  href={`/admin/orders/${encodeURIComponent(order.id)}`}
                >
                  Manage order
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
