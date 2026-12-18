import Link from "next/link";
import { AdminOrderTable } from "@/components/admin/admin-order-table";
import styles from "@/components/admin/record-table.module.css";
import { EmptyState } from "@/components/shared/empty-state";
import { PageIntro } from "@/components/shared/page-intro";
import { requireAdminPage } from "@/lib/auth/session";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { getDatabase, isDatabaseConfigured } from "@/lib/db/d1/client";
import { hasDeliveryChallanStorage } from "@/lib/orders/delivery-challan";
import {
  adminOrderSorts, adminOrderStatuses, adminPaymentStatuses, getAdminOrderPage,
  type AdminOrderSort,
} from "@/lib/admin/order-table";

export const dynamic = "force-dynamic";
export const metadata = { title: "Orders" };

export default async function AdminOrdersPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isCustomAuthConfigured() || !isDatabaseConfigured()) return null;
  await requireAdminPage();

  const db = getDatabase();
  const challansAvailable = await hasDeliveryChallanStorage(db);
  const { records, query, page, pageSize, total } = await getAdminOrderPage(db, await searchParams, challansAvailable);
  const pageUrl = (next: number, sort = query.sort, direction = query.direction) => `?${new URLSearchParams({
    q: query.q, status: query.status, payment: query.payment, sort, direction, page: String(next),
  })}`;
  const keys = Object.keys(adminOrderSorts) as AdminOrderSort[];
  const sortLinks = Object.fromEntries(keys.map((sort) => [sort, {
    href: pageUrl(1, sort, sort === query.sort && query.direction === "asc" ? "desc" : "asc"),
    direction: sort === query.sort ? (query.direction === "asc" ? "ascending" as const : "descending" as const) : undefined,
  }])) as Record<AdminOrderSort, { href: string; direction?: "ascending" | "descending" }>;

  return (
    <>
      <PageIntro eyebrow="Garieva Prince operations" title="Orders">
        <p>Review order status, courier details, and delivery challans.</p>
      </PageIntro>
      <section className="page-content">
        {!challansAvailable && <p>Orders are available. Apply D1 migration 0010 to manage delivery challans.</p>}
        <form method="get" className={styles.orderSearch}>
          <label>Search orders<input type="search" name="q" maxLength={100} defaultValue={query.q} placeholder="Order, customer or tracking number" /></label>
          <button className="primary-link" type="submit">Search</button>
          <details className={styles.orderFilters} open={query.status !== "all" || query.payment !== "all" || undefined}>
            <summary>Filters &amp; sorting</summary>
            <div className="admin-catalog-filters">
          <label>Order status<select name="status" defaultValue={query.status}><option value="all">All</option>
            {adminOrderStatuses.map((status) => <option value={status} key={status}>{status}</option>)}
          </select></label>
          <label>Payment status<select name="payment" defaultValue={query.payment}><option value="all">All</option>
            {adminPaymentStatuses.map((status) => <option value={status} key={status}>{status}</option>)}
          </select></label>
          <label>Sort by<select name="sort" defaultValue={query.sort}>
            {keys.map((sort) => <option value={sort} key={sort}>{adminOrderSorts[sort]}</option>)}
          </select></label>
          <label>Direction<select name="direction" defaultValue={query.direction}>
            <option value="asc">Ascending</option><option value="desc">Descending</option>
          </select></label>
          <button type="submit">Apply filters</button>
          <Link className="text-link" href="/admin/orders">Clear filters</Link>
            </div>
          </details>
        </form>
        <nav className={styles.pagination} aria-label="Order pages">
          {page > 1 && <Link href={pageUrl(page - 1)}>Previous</Link>}
          <span>Page {page} of {Math.max(1, Math.ceil(total / pageSize))} · {total} orders</span>
          {page * pageSize < total && <Link href={pageUrl(page + 1)}>Next</Link>}
        </nav>
        {records.length === 0 ? (
          <div className="content-card">
            <EmptyState title={query.q || query.status !== "all" || query.payment !== "all" ? "No matching orders." : "No orders yet."}
              description={query.q || query.status !== "all" || query.payment !== "all" ? "Try different search words or filters." : "Customer orders will appear here."} />
          </div>
        ) : <AdminOrderTable key={pageUrl(page)} records={records} sortLinks={sortLinks} challansAvailable={challansAvailable} />}
      </section>
    </>
  );
}
