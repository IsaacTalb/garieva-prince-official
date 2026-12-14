import "server-only";
import { z } from "zod";

type DashboardDatabase = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>;

type CountRow = Record<string, unknown> | undefined;

export type AdminDashboardMetrics = {
  products: { available: boolean; total: number; visible: number };
  inventory: { available: boolean; total: number; lowStock: number };
  collections: { available: boolean; total: number; published: number };
  drops: { available: boolean; total: number; upcoming: number };
  orders: { available: boolean; total: number; awaitingPayment: number };
  customers: { available: boolean; total: number };
};

function count(row: CountRow, key: string) {
  const value = Number(row?.[key] ?? 0);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

export async function getAdminDashboardMetrics(
  db: DashboardDatabase,
): Promise<AdminDashboardMetrics> {
  const availableRows = await db`
    SELECT name FROM sqlite_master
    WHERE type = 'table'
      AND name IN (
        'products', 'product_variants', 'collections', 'drops', 'orders', 'users'
      )
  `;
  const available = new Set(availableRows.map((row) => String(row.name)));
  const [variantColumns, productColumns] = await Promise.all([
    available.has("product_variants") ? db`PRAGMA table_info(product_variants)` : [],
    available.has("products") ? db`PRAGMA table_info(products)` : [],
  ]);
  const inventoryReady = variantColumns.some((column) => column.name === "is_active");
  const supportsRemoval = productColumns.some((column) => column.name === "catalog_removed_at");

  const [
    productRows,
    inventoryRows,
    collectionRows,
    dropRows,
    orderRows,
    customerRows,
  ] = await Promise.all([
    available.has("products")
      ? (supportsRemoval ? db`SELECT COUNT(*) AS total,
          SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS visible
        FROM products WHERE catalog_removed_at IS NULL`
        : db`SELECT COUNT(*) AS total, SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS visible FROM products`)
      : Promise.resolve([]),
    inventoryReady
      ? (supportsRemoval ? db`SELECT COUNT(*) AS total,
          SUM(CASE WHEN variant.is_active = 1 AND variant.stock <= 2 THEN 1 ELSE 0 END) AS low_stock
        FROM product_variants variant JOIN products product ON product.id=variant.product_id
        WHERE product.catalog_removed_at IS NULL`
        : db`SELECT COUNT(*) AS total, SUM(CASE WHEN is_active = 1 AND stock <= 2 THEN 1 ELSE 0 END) AS low_stock FROM product_variants`)
      : Promise.resolve([]),
    available.has("collections")
      ? db`SELECT COUNT(*) AS total,
          SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published
        FROM collections WHERE deleted_at IS NULL`
      : Promise.resolve([]),
    available.has("drops")
      ? db`SELECT COUNT(*) AS total,
          SUM(CASE WHEN status IN ('scheduled', 'active') THEN 1 ELSE 0 END) AS upcoming
        FROM drops WHERE deleted_at IS NULL`
      : Promise.resolve([]),
    available.has("orders")
      ? db`SELECT COUNT(*) AS total,
          SUM(CASE WHEN payment_status = 'pending' AND status != 'cancelled' THEN 1 ELSE 0 END) AS awaiting_payment
        FROM orders`
      : Promise.resolve([]),
    available.has("users") && available.has("orders")
      ? db`SELECT COUNT(*) AS total FROM users
        WHERE EXISTS (SELECT 1 FROM orders WHERE orders.user_id = users.id)`
      : Promise.resolve([]),
  ]);

  return {
    products: {
      available: available.has("products"),
      total: count(productRows[0], "total"),
      visible: count(productRows[0], "visible"),
    },
    inventory: {
      available: inventoryReady,
      total: count(inventoryRows[0], "total"),
      lowStock: count(inventoryRows[0], "low_stock"),
    },
    collections: {
      available: available.has("collections"),
      total: count(collectionRows[0], "total"),
      published: count(collectionRows[0], "published"),
    },
    drops: {
      available: available.has("drops"),
      total: count(dropRows[0], "total"),
      upcoming: count(dropRows[0], "upcoming"),
    },
    orders: {
      available: available.has("orders"),
      total: count(orderRows[0], "total"),
      awaitingPayment: count(orderRows[0], "awaiting_payment"),
    },
    customers: {
      available: available.has("users") && available.has("orders"),
      total: count(customerRows[0], "total"),
    },
  };
}

export const dashboardRangeSchema = z.object({
  from: z.iso.date().or(z.literal("")).catch(""),
  to: z.iso.date().or(z.literal("")).catch(""),
});
/** Cash actually verified, not gross merchandise value or unpaid COD balances. */
export async function getOperationalMetrics(db: DashboardDatabase, input: unknown = {}) {
  const range = dashboardRangeSchema.parse(input);
  const tables = new Set((await db`SELECT name FROM sqlite_master WHERE type='table'`).map(row => String(row.name)));
  const paymentReady = ["payments", "orders", "checkout_orders"].every(name => tables.has(name));
  const payments = paymentReady ? (await db`
    SELECT COUNT(*) AS paid_orders, COALESCE(SUM(p.amount), 0) AS verified_receipts
    FROM payments p JOIN orders o ON o.id=p.order_id JOIN checkout_orders c ON c.order_id=o.id
    WHERE p.status='approved' AND o.payment_status='approved' AND o.status!='cancelled'
      AND c.verified_transaction IS NOT NULL AND p.reviewed_at IS NOT NULL
      AND (${range.from} = '' OR date(p.reviewed_at) >= ${range.from})
      AND (${range.to} = '' OR date(p.reviewed_at) <= ${range.to})
  `)[0] : undefined;
  const failures = tables.has("checkout_orders") ? (await db`SELECT COUNT(*) AS total FROM checkout_orders WHERE email_state='failed'`)[0] : undefined;
  const transfers = tables.has("ownership_transfers") ? (await db`SELECT COUNT(*) AS total FROM ownership_transfers WHERE status IN ('initiated','recipient_pending','recipient_verified','confirmed') AND datetime(expires_at)>datetime('now')`)[0] : undefined;
  const activity = tables.has("audit_logs") ? await db`SELECT id, entity_type, action, created_at FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 10` : null;
  const nfc = tables.has("nfc_tags") ? (await db`SELECT COUNT(*) AS registered,
    SUM(CASE WHEN provisioning_status='qa_passed' THEN 1 ELSE 0 END) AS qa_recorded FROM nfc_tags`)[0] : undefined;
  return {
    range,
    nfc: nfc ? { registered: count(nfc, "registered"), qaRecorded: count(nfc, "qa_recorded") } : null,
    verifiedReceipts: payments ? count(payments, "verified_receipts") : null,
    paidOrders: payments ? count(payments, "paid_orders") : null,
    failedEmails: failures ? count(failures, "total") : null,
    pendingTransfers: transfers ? count(transfers, "total") : null,
    activity,
  };
}
