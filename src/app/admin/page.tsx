import { isPasswordStorageReady } from "@/lib/auth/password-accounts";
import { getAdminDashboardMetrics, getOperationalMetrics } from "@/lib/admin/dashboard";
import { requireAdminPageCapability } from "@/lib/auth/admin-capabilities";
import { redirect } from "next/navigation";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { getDatabase, isDatabaseConfigured } from "@/lib/db/d1/client";
import Link from "next/link";
import styles from "@/components/admin/admin-workspace.module.css";
import {
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  CircleAlert,
  CreditCard,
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
  const user = await requireAdminPageCapability();
  if (user.workspaceRole === "stock_keeper") redirect("/admin/stock-room");
  if (user.workspaceRole === "fulfillment") redirect("/admin/fulfillment");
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
      <section className={styles.overviewHero} aria-labelledby="workbench-title">
        <div className={styles.introCopy}>
          <p className={styles.eyebrow}>GARIEVA PRINCE / OPERATIONS</p>
          <h1 id="workbench-title">Control room<span>.</span></h1>
          <p>Track sales, manage inventory, and keep orders moving.</p>
        </div>
        <Link className={styles.heroAction} href="/admin/payments">
          <CreditCard size={20} aria-hidden="true" />
          <span><strong>Payment review</strong><small>Check bank payments and order proof</small></span>
          <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
      </section>
      <section className="page-content admin-dashboard">
        <section aria-labelledby="verified-operations">
          <div className="admin-section-heading">
            <div>
              <p className="eyebrow">Verified data</p>
              <h2 id="verified-operations">Operations</h2>
            </div>
            <span><CheckCircle2 size={15} /> Database snapshot</span>
          </div>
          <form method="get" className="admin-date-filter">
            <label>
              Receipts reviewed from
              <input type="date" name="from" defaultValue={operations.range.from} />
            </label>
            <label>
              Through (inclusive)
              <input type="date" name="to" defaultValue={operations.range.to} />
            </label>
            <button type="submit" className="outline-button">Apply date range</button>
          </form>
          <div className="admin-operations-grid">
            <article className={`admin-operation-metric ${styles.receipts}`}>
              <span className="admin-dashboard-icon"><CreditCard size={18} aria-hidden="true" /></span>
              <div><p>Verified receipts</p><strong>{operations.verifiedReceipts === null ? "Unavailable" : formatCount(operations.verifiedReceipts)}</strong><small>MMK</small></div>
            </article>
            <article className="admin-operation-metric">
              <span className="admin-dashboard-icon"><CheckCircle2 size={18} /></span>
              <div><p>Approved-payment orders</p><strong>{operations.paidOrders ?? "Unavailable"}</strong><small>Current snapshot</small></div>
            </article>
            <article className="admin-operation-metric">
              <span className="admin-dashboard-icon"><CircleAlert size={18} /></span>
              <div><p>Failed confirmation emails</p><strong>{operations.failedEmails ?? "Unavailable"}</strong><small>Current snapshot</small></div>
            </article>
            <article className="admin-operation-metric">
              <span className="admin-dashboard-icon"><ShoppingBag size={18} /></span>
              <div><p>Unexpired pending transfers</p><strong>{operations.pendingTransfers ?? "Unavailable"}</strong><small>Current snapshot</small></div>
            </article>
          </div>
          <p className="admin-operation-note">
            Approved-payment orders include deposit-approved orders; they are not necessarily fully paid.
            Bank-verified receipts use the selected review dates, or all time when blank.
            Deposits count at their actual received amount; unpaid balances and delivery fees are excluded.
          </p>
          <div className="admin-verification-grid">
            <article className="admin-verification-card">
              <p className="eyebrow">NFC records</p>
              <h3>Reader status</h3>
              {operations.nfc
                ? <p><strong>{operations.nfc.registered}</strong> registered tags; <strong>{operations.nfc.qaRecorded}</strong> recorded QA-passed tags.</p>
                : <p>NFC storage unavailable.</p>}
              <span className="admin-settings-status">Reader disconnected</span>
              <p>Cryptographic authenticity remains unverified.</p>
            </article>
            <article className="admin-verification-card">
              <p className="eyebrow">Audit trail</p>
              <h3>Recent admin activity</h3>
              {operations.activity === null
                ? <p>Unavailable</p>
                : operations.activity.length === 0
                  ? <p>No recorded activity.</p>
                  : <ul className="admin-activity-list">
                      {operations.activity.map((row) => (
                        <li key={String(row.id)}>
                          <span>{String(row.entity_type)}</span>
                          <strong>{String(row.action)}</strong>
                          <small>{String(row.created_at)}</small>
                        </li>
                      ))}
                    </ul>}
            </article>
          </div>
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
              className={`admin-dashboard-card ${styles.overviewTile}`}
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
