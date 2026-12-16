import Link from "next/link";
import { PageIntro } from "@/components/shared/page-intro";
import { DeliveryChallanAdmin } from "@/components/orders/delivery-challan-admin";
import { requireAdminPageCapability } from "@/lib/auth/admin-capabilities";
import { getDatabase } from "@/lib/db/d1/client";
import { getAdminOrder, hasDeliveryChallanStorage } from "@/lib/orders/delivery-challan";

export const metadata = { title: "Fulfillment" };

export default async function Fulfillment({ searchParams }: { searchParams: Promise<{ q?: string; order?: string; page?: string }> }) {
  await requireAdminPageCapability("fulfillment:manage");
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const requested = typeof params.order === "string" ? params.order.slice(0, 255) : "";
  const page = typeof params.page === "string" ? Math.max(1, Math.min(5000, Math.floor(Number(params.page)) || 1)) : 1;
  const db = getDatabase();
  const rows = await db`
    SELECT id, order_number, status, tracking_number FROM orders
    WHERE payment_status = 'approved' AND status IN ('paid','processing','shipped','delivered')
      AND instr(lower(order_number || ' ' || coalesce(tracking_number, '')), lower(${query})) > 0
    ORDER BY CASE WHEN status IN ('paid','processing') THEN 0 ELSE 1 END, created_at DESC, id LIMIT 31 OFFSET ${(page - 1) * 30}
  `;
  const [selected] = requested ? await db`
    SELECT o.id, o.customer_name, o.customer_phone, c.delivery_address, c.delivery_fee, c.balance_due
    FROM orders o LEFT JOIN checkout_orders c ON c.order_id = o.id
    WHERE o.id = ${requested} AND o.payment_status = 'approved' AND o.status IN ('paid','processing','shipped','delivered')
  ` : [];
  const challans = selected ? await hasDeliveryChallanStorage(db) : false;
  const order = selected ? await getAdminOrder(db, String(selected.id), challans) : null;
  return <>
    <PageIntro eyebrow="Staff workspace" title="Fulfillment"><p>Find approved orders, check delivery details, and add courier tracking.</p></PageIntro>
    <section className="page-content">
      {order && selected && order.paymentStatus === "approved" && ["paid","processing","shipped","delivered"].includes(order.status) && (
        <article className="content-card">
          <h2>Order {order.orderNumber}</h2>
          <p>{selected.customer_name} · {selected.customer_phone}</p>
          <p>{selected.delivery_address ?? "No delivery address recorded."}</p>
          <p>Collect on delivery: {(Number(selected.balance_due ?? 0) + Number(selected.delivery_fee ?? 0)).toLocaleString("en-US")} MMK</p>
          {challans && <DeliveryChallanAdmin orderId={order.id} courier={order.courier} trackingNumber={order.trackingNumber}
            document={order.deliveryChallan} canShip={order.status !== "delivered"} />}
        </article>
      )}
      <form method="get" className="admin-catalog-filters">
        <label>Order or tracking number<input name="q" type="search" maxLength={100} defaultValue={query} /></label>
        <button type="submit">Search</button>
      </form>
      <div className="account-record-list">
        {rows.slice(0, 30).map(row => <article className="content-card" key={String(row.id)}>
          <h2>Order {row.order_number}</h2><p>{row.status} · {row.tracking_number ?? "No tracking yet"}</p>
          <Link className="outline-button" href={`?${new URLSearchParams({ order: String(row.id), q: query, page: String(page) })}`}>Open delivery</Link>
        </article>)}
        {!rows.length && <p>No matching approved orders.</p>}
      </div>
      <nav aria-label="Fulfillment pages">
        {page > 1 && <Link className="text-link" href={`?${new URLSearchParams({ q: query, page: String(page - 1) })}`}>Previous page</Link>}
        {rows.length > 30 && page < 5000 && <Link className="text-link" href={`?${new URLSearchParams({ q: query, page: String(page + 1) })}`}>Next page</Link>}
      </nav>
    </section>
  </>;
}
