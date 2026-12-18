import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowUpRight, Boxes, ChartNoAxesColumn, ChevronDown, ChevronRight, CircleAlert,
  CreditCard, Layers, Package, Plus, Settings, ShoppingBag, Truck, Users,
} from "lucide-react";
import { isPasswordStorageReady } from "@/lib/auth/password-accounts";
import { getAdminDashboardMetrics, getOperationalMetrics } from "@/lib/admin/dashboard";
import { requireAdminPageCapability } from "@/lib/auth/admin-capabilities";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { getDatabase, isDatabaseConfigured } from "@/lib/db/d1/client";
import styles from "./workspace-home.module.css";

export const metadata = { title: "Overview" };

const number = new Intl.NumberFormat("en-US");
function count(value: number | null) {
  return value === null ? "Unavailable" : number.format(value);
}

export default async function AdminPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  // Recheck at the page boundary; layouts are not a substitute for authorization.
  if (!isCustomAuthConfigured() || !isDatabaseConfigured()) return null;
  const user = await requireAdminPageCapability();
  if (user.workspaceRole === "stock_keeper") redirect("/admin/stock-room");
  if (user.workspaceRole === "fulfillment") redirect("/admin/fulfillment");

  const db = getDatabase();
  const params = await searchParams ?? {};
  const [metrics, operations, passwordReady] = await Promise.all([
    getAdminDashboardMetrics(db),
    getOperationalMetrics(db, params),
    isPasswordStorageReady().catch(() => null),
  ]);
  const { products, inventory, orders, collections, drops, customers } = metrics;
  const storageNeedsReview = !inventory.available || !collections.available || !drops.available;
  const dated = Boolean(operations.range.from || operations.range.to);
  const queues = [
    { name: "Review payments", href: "/admin/payments?filter=review", icon: CreditCard },
    { name: "Pack orders", href: "/admin/fulfillment?queue=pack", icon: Truck },
    { name: "Check low stock", href: "/admin/stock-room?queue=low", icon: Boxes,
      note: inventory.available ? `${count(inventory.lowStock)} low-stock variants` : "Unavailable" },
    { name: "All orders", href: "/admin/orders", icon: ShoppingBag,
      note: orders.available ? `${count(orders.total)} total · ${count(orders.awaitingPayment)} pending payment` : "Unavailable" },
  ];
  const catalog = [
    { name: "Products", href: "/admin/products", icon: Package,
      note: products.available ? `${count(products.visible)} visible of ${count(products.total)}` : "Unavailable" },
    { name: "Inventory", href: "/admin/inventory", icon: Boxes,
      note: inventory.available ? `${count(inventory.total)} variants · ${count(inventory.lowStock)} low` : "Unavailable" },
    { name: "Collections", href: "/admin/collections", icon: Layers,
      note: collections.available ? `${count(collections.published)} published of ${count(collections.total)}` : "Unavailable" },
    { name: "New drops", href: "/admin/drops", icon: ShoppingBag,
      note: drops.available ? `${count(drops.upcoming)} active or scheduled of ${count(drops.total)}` : "Unavailable" },
  ];

  return (
    <section className={styles.home} aria-labelledby="workbench-title">
      <header className={styles.header}>
        <div><p className={styles.kicker}>Garieva Prince operations</p><h1 id="workbench-title">Today’s work</h1></div>
        <Link className={styles.add} href="/admin/products/new"><Plus size={18} aria-hidden="true" />Add product</Link>
      </header>

      {storageNeedsReview && (
        <aside className={styles.notice} role="status">
          <CircleAlert size={18} aria-hidden="true" />
          <span><strong>Catalog storage needs review.</strong> Check migrations 0016 and 0019 against the D1 ledger before applying changes. <Link href="/admin/collections">Review catalog</Link></span>
        </aside>
      )}
      {passwordReady === false && (
        <aside className={styles.notice} role="status">
          <CircleAlert size={18} aria-hidden="true" />
          <span><strong>Password sign-in is unavailable.</strong> Check migration 0012 and the Worker’s database binding.</span>
        </aside>
      )}
      {operations.failedEmails !== null && operations.failedEmails > 0 && (
        <aside className={styles.notice} role="status">
          <CircleAlert size={18} aria-hidden="true" />
          <span>Failed confirmation emails: {count(operations.failedEmails)}. <Link href="/admin/orders">Check orders</Link></span>
        </aside>
      )}

      <div className={styles.groups}>
        {[{ title: "Start here", items: queues }, { title: "Catalog", items: catalog }].map(({ title, items }) =>
          <nav key={title} aria-label={title}>
            <h2>{title}</h2>
            <div className={styles.list}>
              {items.map(({ name, href, icon: Icon, note }) =>
                <Link href={href} key={href} className={styles.row}>
                  <Icon size={19} strokeWidth={1.65} aria-hidden="true" />
                  <span>{name}</span>
                  <small>{note}</small>
                  <ChevronRight size={16} aria-hidden="true" />
                </Link>
              )}
            </div>
          </nav>
        )}
      </div>

      <nav className={styles.tools} aria-label="Store tools">
        <Link href="/admin/reports"><ChartNoAxesColumn size={17} aria-hidden="true" />Sales reports</Link>
        <Link href="/admin/settings"><Settings size={17} aria-hidden="true" />Settings</Link>
        {user.workspaceRole === "owner" && <Link href="/admin/staff-access"><Users size={17} aria-hidden="true" />Staff access</Link>}
      </nav>

      <div className={styles.list}>
        <details open={dated} key={`${operations.range.from}:${operations.range.to}`}>
          <summary className={styles.summary}>
            <span>Verified receipts</span>
            <strong>{operations.verifiedReceipts === null ? "Unavailable" : `${count(operations.verifiedReceipts)} MMK`}</strong>
            <ChevronDown size={17} aria-hidden="true" />
          </summary>
          <div className={styles.detail}>
            <p>Only bank-confirmed amounts, including COD deposits. This excludes outstanding balances and delivery fees. Leave dates blank for all time.</p>
            <form method="get" className={styles.range}>
              <label>Reviewed from<input type="date" name="from" defaultValue={operations.range.from} /></label>
              <label>Through<input type="date" name="to" defaultValue={operations.range.to} /></label>
              <button type="submit">Apply dates</button>
              {dated && <Link href="/admin">Clear dates</Link>}
            </form>
            <p>Approved orders: <strong>{count(operations.paidOrders)}</strong>. This includes orders with only a deposit paid.</p>
          </div>
        </details>
        <details>
          <summary className={styles.summary}><span>Store activity</span><ChevronDown size={17} aria-hidden="true" /></summary>
          <div className={styles.detail}>
            <div className={styles.stats}>
              <Link href="/admin/customers">Customers with orders: {customers.available ? count(customers.total) : "Unavailable"}</Link>
              <Link href="/admin/transfers">Pending transfers: {count(operations.pendingTransfers)}</Link>
              <span>Failed confirmation emails: {count(operations.failedEmails)}</span>
            </div>
            <h3>Recent actions</h3>
            {operations.activity === null ? <p>Unavailable</p> : !operations.activity.length ? <p>No recorded activity.</p> :
              <ul className={styles.log}>
                {operations.activity.map((row) =>
                  <li key={String(row.id)}><span>{String(row.entity_type)} · {String(row.action)}</span><time>{String(row.created_at)}</time></li>
                )}
              </ul>}
            <Link href="/admin/activity">View activity <ArrowUpRight size={15} aria-hidden="true" /></Link>
          </div>
        </details>
        <details>
          <summary className={styles.summary}><span>NFC reader</span><small>Disconnected</small><ChevronDown size={17} aria-hidden="true" /></summary>
          <div className={styles.detail}>
            <p>{operations.nfc ? `${count(operations.nfc.registered)} tags registered · ${count(operations.nfc.qaRecorded)} recorded as QA passed.` : "NFC storage unavailable."} Cryptographic authenticity remains unverified.</p>
            <Link href="/admin/nfc">NFC inventory <ArrowUpRight size={15} aria-hidden="true" /></Link>
          </div>
        </details>
      </div>
    </section>
  );
}
