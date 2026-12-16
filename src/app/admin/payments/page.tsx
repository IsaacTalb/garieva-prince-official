import Link from "next/link";
import { PageIntro } from "@/components/shared/page-intro";
import { requireAdminPageCapability } from "@/lib/auth/admin-capabilities";
import { getDatabase } from "@/lib/db/d1/client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payment review" };
const pageSize = 25;

type Filter = "review" | "waiting" | "processed";
type PageProps = { searchParams: Promise<{ filter?: string | string[]; page?: string | string[] }> };

export default async function PaymentsPage({ searchParams }: PageProps) {
  await requireAdminPageCapability("payment:review");
  const query = await searchParams;
  const filter: Filter = query.filter === "waiting" || query.filter === "processed" ? query.filter : "review";
  const page = typeof query.page === "string" && /^[1-9]\d{0,4}$/.test(query.page) ? Number(query.page) : 1;
  const href = (state: Filter, next = 1) => `/admin/payments?filter=${state}&page=${next}`;
  const db = getDatabase();
  const [available] = await db`SELECT 1 FROM sqlite_master WHERE name='checkout_payment_proofs' AND type='table'`;
  const rows = available ? await db`
    SELECT o.id, o.order_number, p.method, p.amount, o.payment_status,
           proof.submitted_at, checkout.delivery_city, proof.replacement_requested_at
    FROM checkout_orders checkout JOIN orders o ON checkout.order_id=o.id JOIN payments p ON p.order_id=o.id
    LEFT JOIN checkout_payment_proofs proof ON proof.order_id=o.id
    WHERE CASE ${filter}
      WHEN 'waiting' THEN o.status='pending' AND o.payment_status='pending' AND ((proof.order_id IS NULL AND checkout.delivery_city IS NOT NULL) OR proof.replacement_requested_at IS NOT NULL)
      WHEN 'processed' THEN o.payment_status != 'pending'
      ELSE o.status='pending' AND o.payment_status='pending' AND proof.replacement_requested_at IS NULL AND (proof.order_id IS NOT NULL OR checkout.delivery_city IS NULL)
    END
    ORDER BY COALESCE(proof.submitted_at, o.created_at) DESC, o.id DESC
    LIMIT ${pageSize + 1} OFFSET ${(page - 1) * pageSize}
  ` : [];
  const filters = { review: "Ready for review", waiting: "Awaiting screenshot", processed: "Reviewed" } satisfies Record<Filter, string>;

  return <>
    <PageIntro eyebrow="Garieva Prince operations" title="Payment review">
      <p>Review submitted MMQR screenshots against the actual merchant transaction. Screenshots never approve a payment.</p>
    </PageIntro>
    <section className="page-content">
      <nav aria-label="Payment review filters" className="checkout-form">
        {Object.entries(filters).map(([key, label]) =>
          <Link key={key} className="outline-button" href={href(key as Filter)} aria-current={key === filter ? "page" : undefined}>{label}</Link>)}
      </nav>
      {!available ? <p>Payment screenshot storage is not configured on this database. You can review older orders from the <Link href="/admin/orders">orders page</Link>.</p>
        : rows.length === 0 ? <p>No matching payments.</p>
        : <div className="account-record-list" aria-label={filters[filter]}>
          {rows.slice(0, pageSize).map((row) => <article className="content-card account-record" key={String(row.id)}>
            <div><h2>Order {String(row.order_number)}</h2>
              <p>{row.method === "cod" ? "COD deposit" : "Full MMQR"} · {Number(row.amount).toLocaleString("en-US")} MMK</p>
              <p>{row.replacement_requested_at != null ? "Replacement requested" : row.submitted_at != null ? "Screenshot received" : row.delivery_city == null ? "Legacy checkout" : "No screenshot"} · {String(row.payment_status)}</p>
            </div>
            <Link className="outline-button" href={`/admin/orders/${encodeURIComponent(String(row.id))}`}>Open order</Link>
          </article>)}
        </div>}
      <nav aria-label="Payment pages" className="checkout-form">
        {page > 1 && <Link href={href(filter, page - 1)}>Previous</Link>}
        {rows.length > pageSize && <Link href={href(filter, page + 1)}>Next</Link>}
      </nav>
    </section>
  </>;
}
