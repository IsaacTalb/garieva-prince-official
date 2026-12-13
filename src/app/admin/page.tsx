import { PageIntro } from "@/components/shared/page-intro";
import { isPasswordStorageReady } from "@/lib/auth/password-accounts";
import { getAdminDashboardMetrics, getOperationalMetrics } from "@/lib/admin/dashboard";
import { requireAdminPage } from "@/lib/auth/session";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { getDatabase, isDatabaseConfigured } from "@/lib/db/d1/client";
import Link from "next/link";
import {
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  CircleAlert,
  Layers,
  Package,
  ShoppingBag,
  Users,
} from "lucide-react";

export const metadata = { title: "Operations" };

function formatCount(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

export default async function AdminPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  // Recheck at the page boundary; layouts are not a substitute for authorization.
  if (!isCustomAuthConfigured() || !isDatabaseConfigured()) return null;
  await requireAdminPage();
  const metrics = await getAdminDashboardMetrics(getDatabase());
  const operations = await getOperationalMetrics(getDatabase(), await searchParams ?? {});
  const passwordReady = await isPasswordStorageReady().catch(() => null);
  const cards = [
    {
      title: "Products",
      href: "/admin/products",
      icon: Package,
      value: metrics.products.available ? formatCount(metrics.products.total) : "Unavailable",
      detail: metrics.products.available
        ? `${formatCount(metrics.products.visible)} visible`
        : "Product table not found",
      available: metrics.products.available,
      action: "Manage products",
    },
    {
      title: "Inventory",
      href: "/admin/inventory",
      icon: Boxes,
      value: metrics.inventory.available ? formatCount(metrics.inventory.total) : "Unavailable",
      detail: metrics.inventory.available
        ? `${formatCount(metrics.inventory.lowStock)} variants at low stock`
        : "Variant visibility schema missing",
      available: metrics.inventory.available,
      action: "Review inventory",
    },
    {
      title: "Collections",
      href: "/admin/collections",
      icon: Layers,
      value: metrics.collections.available ? formatCount(metrics.collections.total) : "Setup needed",
      detail: metrics.collections.available
        ? `${formatCount(metrics.collections.published)} published`
        : "Collections table is missing",
      available: metrics.collections.available,
      action: metrics.collections.available ? "Manage collections" : "Review storage",
    },
    {
      title: "New Drops",
      href: "/admin/drops",
      icon: ShoppingBag,
      value: metrics.drops.available ? formatCount(metrics.drops.total) : "Setup needed",
      detail: metrics.drops.available
        ? `${formatCount(metrics.drops.upcoming)} scheduled or active`
        : "Drops table is missing",
      available: metrics.drops.available,
      action: metrics.drops.available ? "Manage drops" : "Review storage",
    },
    {
      title: "Orders",
      href: "/admin/orders",
      icon: ShoppingBag,
      value: metrics.orders.available ? formatCount(metrics.orders.total) : "Unavailable",
      detail: metrics.orders.available
        ? `${formatCount(metrics.orders.awaitingPayment)} awaiting payment review`
        : "Orders table not found",
      available: metrics.orders.available,
      action: "Review orders",
    },
    {
      title: "Customers",
      href: "/admin/customers",
      icon: Users,
      value: metrics.customers.available ? formatCount(metrics.customers.total) : "Unavailable",
      detail: metrics.customers.available ? "Customer and account records" : "Users table not found",
      available: metrics.customers.available,
      action: "View customers",
    },
  ];
  const storageNeedsReview =
    !metrics.inventory.available || !metrics.collections.available || !metrics.drops.available;

  return (
    <>
      <PageIntro eyebrow="Garieva Prince · Operations" title="Good day, team">
        <p>Your store at a glance. Review what needs attention, then jump straight into the work.</p>
      </PageIntro>
      <section className="page-content admin-dashboard">
        <section aria-labelledby="verified-operations">
          <h2 id="verified-operations">Verified operations</h2>
          <form method="get"><label>Receipts reviewed from<input type="date" name="from" defaultValue={operations.range.from} /></label><label>Through (inclusive)<input type="date" name="to" defaultValue={operations.range.to} /></label><button type="submit">Apply date range</button></form>
          <dl>
            <dt>Verified receipts (MMK)</dt><dd>{operations.verifiedReceipts === null ? "Unavailable" : formatCount(operations.verifiedReceipts)}</dd>
            <dt>Approved-payment orders</dt><dd>{operations.paidOrders ?? "Unavailable"}</dd>
            <dt>Failed confirmation emails</dt><dd>{operations.failedEmails ?? "Unavailable"}</dd>
            <dt>Unexpired pending transfers</dt><dd>{operations.pendingTransfers ?? "Unavailable"}</dd>
          </dl>
          <p>Approved-payment orders include deposit-approved orders; they are not necessarily fully paid. Bank-verified receipts within the selected review dates (all time when blank). Other operational counts are current snapshots. Deposits count at their actual received amount; unpaid balances and delivery fees are excluded.</p>
          <h3>NFC records (not live verification)</h3>
          {operations.nfc ? <p>{operations.nfc.registered} registered tags; {operations.nfc.qaRecorded} recorded QA-passed tags. Reader disconnected; cryptographic authenticity remains unverified.</p> : <p>NFC storage unavailable. Authenticity unverified.</p>}
          <h3>Recent admin activity</h3>
          {operations.activity === null ? <p>Unavailable</p> : operations.activity.length === 0 ? <p>No recorded activity.</p> : <ul>{operations.activity.map(row => <li key={String(row.id)}>{String(row.created_at)} / {String(row.entity_type)} / {String(row.action)}</li>)}</ul>}
        </section>
        {storageNeedsReview && (
          <aside className="admin-schema-notice" role="status">
            <span className="admin-notice-icon"><CircleAlert size={19} /></span>
            <div>
              <strong>Catalog storage needs review</strong>
              <p>One or more catalog tables or visibility columns are unavailable. Review migrations 0016 and 0019 against the D1 migration ledger and schema before applying anything; do not replay a batch against a mismatched ledger.</p>
            </div>
            <Link href="/admin/collections">Review catalog <ArrowUpRight size={15} /></Link>
          </aside>
        )}
        {passwordReady === false && (
          <aside className="admin-schema-notice admin-schema-notice--warning" role="status">
            <span className="admin-notice-icon"><CircleAlert size={19} /></span>
            <div>
              <strong>Password sign-in is unavailable</strong>
              <p>Review migration 0012 and the database bound to this Worker before making any schema changes.</p>
            </div>
          </aside>
        )}
        <div className="admin-section-heading">
          <div><p className="eyebrow">Store pulse</p><h2>Overview</h2></div>
          <span><CheckCircle2 size={15} /> Live database counts</span>
        </div>
        <div className="admin-dashboard-grid">
          {cards.map((card) => (
            <Link
              className="admin-dashboard-card"
              data-unavailable={!card.available || undefined}
              href={card.href}
              key={card.title}
            >
              <span className="admin-dashboard-icon"><card.icon size={18} strokeWidth={1.8} /></span>
              <span className="admin-dashboard-card-title">{card.title}</span>
              <strong className="admin-dashboard-value">{card.value}</strong>
              <span className="admin-dashboard-detail">{card.detail}</span>
              <span className="admin-dashboard-action">{card.action}<ArrowUpRight size={14} /></span>
            </Link>
          ))}
        </div>
        <div className="admin-section-heading admin-section-heading--quick">
          <div><p className="eyebrow">Move work forward</p><h2>Quick access</h2></div>
        </div>
        <div className="admin-quick-links">
          <Link href="/admin/orders"><ShoppingBag size={18} /><span><strong>Order operations</strong><small>Review payments, delivery, and tracking</small></span><ArrowUpRight size={15} /></Link>
          <Link href="/admin/products"><Package size={18} /><span><strong>Catalog studio</strong><small>Edit products and merchandise details</small></span><ArrowUpRight size={15} /></Link>
          <Link href="/admin/settings"><Layers size={18} /><span><strong>Storefront content</strong><small>Manage the homepage and site settings</small></span><ArrowUpRight size={15} /></Link>
        </div>
      </section>
    </>
  );
}
