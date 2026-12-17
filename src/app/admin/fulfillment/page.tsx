import styles from "@/components/admin/admin-workspace.module.css";
import { fulfillmentQueues, queueKey } from "@/lib/admin/workspace-queues";
import Link from "next/link";
import { PageIntro } from "@/components/shared/page-intro";
import { DeliveryChallanAdmin } from "@/components/orders/delivery-challan-admin";
import { requireAdminPageCapability } from "@/lib/auth/admin-capabilities";
import { getDatabase } from "@/lib/db/d1/client";
import { getAdminOrder, hasDeliveryChallanStorage } from "@/lib/orders/delivery-challan";

export const metadata = { title: "Fulfillment" };

export default async function Fulfillment({ searchParams }: { searchParams: Promise<{ q?: string; queue?: string; order?: string; page?: string }> }) {
  await requireAdminPageCapability("fulfillment:manage");
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const queue = queueKey(fulfillmentQueues, params.queue);
  const requested = typeof params.order === "string" ? params.order.slice(0, 255) : "";
  const page = typeof params.page === "string" ? Math.max(1, Math.min(5000, Math.floor(Number(params.page)) || 1)) : 1;
  const db = getDatabase();
  const rows = await db`
    SELECT id, order_number, status, tracking_number FROM orders
    WHERE payment_status = 'approved' AND status IN ('paid','processing','shipped','delivered')
      AND CASE ${queue} WHEN 'pack' THEN status IN ('paid','processing') WHEN 'shipped' THEN status = 'shipped' ELSE 1 END
      AND instr(lower(order_number || ' ' || coalesce(tracking_number, '')), lower(${query})) > 0
    ORDER BY CASE WHEN status IN ('paid','processing') THEN 0 ELSE 1 END,
      CASE WHEN status IN ('paid','processing') THEN created_at END ASC, created_at DESC, id LIMIT 31 OFFSET ${(page - 1) * 30}
  `;
  const [selected] = requested ? await db`
    SELECT o.id, o.customer_name, o.customer_phone, c.delivery_address,
      MAX(0, COALESCE(c.delivery_fee,0)-COALESCE(cash.shipping_amount,0)) AS delivery_fee,
      MAX(0, COALESCE(c.balance_due,0)-COALESCE(cash.merchandise_amount,0)) AS balance_due
    FROM orders o LEFT JOIN checkout_orders c ON c.order_id = o.id
    LEFT JOIN checkout_cod_settlements cash ON cash.order_id=o.id
    WHERE o.id = ${requested} AND o.payment_status = 'approved' AND o.status IN ('paid','processing','shipped','delivered')
  ` : [];
  const items = selected ? await db`
    SELECT i.id, i.quantity, p.name, v.color_name, v.size
    FROM order_items i LEFT JOIN products p ON p.id = i.product_id
    LEFT JOIN product_variants v ON v.id = i.variant_id AND v.product_id = i.product_id
    WHERE i.order_id = ${requested} ORDER BY p.name, v.color_name, v.size, i.id
  ` : [];
  const challans = selected ? await hasDeliveryChallanStorage(db) : false;
  const order = selected ? await getAdminOrder(db, String(selected.id), challans) : null;
  return <>
    <PageIntro eyebrow="Staff workspace" title="Fulfillment"><p>Find approved orders, check delivery details, and add courier tracking.</p></PageIntro>
    <section className="page-content">
      {order && selected && order.paymentStatus === "approved" && ["paid","processing","shipped","delivered"].includes(order.status) && (
        <article className={`content-card ${styles.delivery}`}>
          <header>
            <h2>Order {order.orderNumber}</h2>
            <Link className="text-link" href={`?${new URLSearchParams({ queue, q: query, page: String(page) })}`}>Close delivery</Link>
          </header>
          <h3>Packing list</h3>
          {items.length ? <ul>{items.map(item => <li key={item.id}>
            <strong>{item.quantity} × </strong>{[item.name ?? "Unlisted product", item.color_name, item.size].filter(Boolean).join(" · ")}
          </li>)}</ul> : <p>No items recorded. Check this order before packing.</p>}
          <h3>Delivery</h3>
          <p>{selected.customer_name} · {selected.customer_phone}</p>
          <p>{selected.delivery_address ?? "No delivery address recorded."}</p>
          <p>Collect on delivery: {(Number(selected.balance_due ?? 0) + Number(selected.delivery_fee ?? 0)).toLocaleString("en-US")} MMK</p>
          {challans && <DeliveryChallanAdmin orderId={order.id} courier={order.courier} trackingNumber={order.trackingNumber}
            key={JSON.stringify([order.id, order.status, order.courier, order.trackingNumber])}
            canRecordTracking={order.status === "paid" || order.status === "processing"}
            document={order.deliveryChallan} canShip={order.status !== "delivered"} />}
        </article>
      )}
      <nav className={`checkout-form ${styles.queueFilters}`} aria-label="Fulfillment queues">
        {fulfillmentQueues.map(({ key, title }) => <Link key={key} className="outline-button"
          aria-current={queue === key ? "page" : undefined}
          href={`?${new URLSearchParams({ q: query, queue: key })}`}>{title}</Link>)}
      </nav>
      <form method="get" className="admin-catalog-filters">
        <input type="hidden" name="queue" value={queue} />
        <label>Order or tracking number<input name="q" type="search" maxLength={100} defaultValue={query} /></label>
        <button type="submit">Search</button>
      </form>
      <div className={styles.queueList}>
        {rows.slice(0, 30).map(row => <article key={String(row.id)}>
          <span><strong>{row.order_number}</strong><small>{row.status} · {row.tracking_number || "No tracking yet"}</small></span>
          <Link prefetch={false} className="outline-button" href={`?${new URLSearchParams({ order: String(row.id), q: query, queue, page: String(page) })}`}>Open delivery</Link>
        </article>)}
        {!rows.length && <p>No matching approved orders.</p>}
      </div>
      <nav aria-label="Fulfillment pages">
        {page > 1 && <Link className="text-link" href={`?${new URLSearchParams({ q: query, queue, page: String(page - 1) })}`}>Previous page</Link>}
        {rows.length > 30 && page < 5000 && <Link className="text-link" href={`?${new URLSearchParams({ q: query, queue, page: String(page + 1) })}`}>Next page</Link>}
      </nav>
    </section>
  </>;
}
