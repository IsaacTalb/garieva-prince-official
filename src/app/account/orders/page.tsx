import { Suspense } from "react";
import { AccountProfileShell } from "@/components/account/account-profile-shell";
import styles from "@/components/account/account-profile-shell.module.css";
import { EmptyState } from "@/components/shared/empty-state";
import { requirePageUser } from "@/lib/auth/session";
import { getUserOrders } from "@/lib/db/d1/orders";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata = { title: "My orders" };

export default async function AccountOrdersPage() {
  const user = await requirePageUser();

  return (
    <AccountProfileShell user={user} active="orders">
      <section className={styles.body} aria-labelledby="order-history">
        <h2 id="order-history">Order history</h2>
        <p className={styles.intro}>Review the order and payment status of your purchases.</p>
        <Suspense fallback={<div className="content-card" role="status">Loading orders…</div>}>
          <OrderHistory userId={user.id} />
        </Suspense>
      </section>
    </AccountProfileShell>
  );
}

async function OrderHistory({ userId }: { userId: string }) {
  const { rows: orders } = await getUserOrders(userId);
  return orders.length === 0 ? (
    <div className="content-card">
      <EmptyState
        title="No orders yet."
        description="Orders connected to your account will appear here."
      />
    </div>
  ) : (
    <div className="account-record-list">
      {orders.map((order) => (
        <article className="content-card account-record" key={order.id}>
          <div>
            <p className="eyebrow">Order {order.order_number}</p>
            <h2>{order.status}</h2>
            <p>Placed {order.created_at}</p>
          </div>
          <dl>
            <div><dt>Payment</dt><dd>{order.payment_status}</dd></div>
            <div><dt>Total</dt><dd>{order.total_amount.toLocaleString()}</dd></div>
            <div>
              <dt>Tracking</dt>
              <dd>{order.tracking_number ?? "Not available"}</dd>
            </div>
          </dl>
          <Link
            className="outline-button"
            href={`/account/orders/${encodeURIComponent(order.id)}`}
          >
            View order
          </Link>
        </article>
      ))}
    </div>
  );
}
