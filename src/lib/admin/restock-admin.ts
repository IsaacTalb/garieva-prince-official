import "server-only";

import type { getDatabase } from "@/lib/db/d1/client";

type Db = ReturnType<typeof getDatabase>;
export type AdminRestockRow = {
  id: string;
  email: string;
  product_name: string | null;
  variant_size: string | null;
  variant_color: string | null;
  status: "active" | "notified" | "cancelled";
  created_at: string;
};

export async function listAdminRestockSubscriptions(db: Db, page: number) {
  const pageSize = 25;
  const offset = (page - 1) * pageSize;
  const rows = await db`
    SELECT subscription.id, subscription.email, subscription.status, subscription.created_at,
      product.name AS product_name, variant.size AS variant_size, variant.color_name AS variant_color
    FROM restock_subscriptions subscription
    LEFT JOIN products product ON product.id = subscription.product_id
    LEFT JOIN product_variants variant ON variant.id = subscription.variant_id AND variant.product_id = subscription.product_id
    ORDER BY subscription.created_at DESC, subscription.id DESC
    LIMIT ${pageSize + 1} OFFSET ${offset}
  ` as AdminRestockRow[];
  return { rows: rows.slice(0, pageSize), hasMore: rows.length > pageSize };
}

export async function cancelAdminRestockSubscription(db: Pick<Db, "batch">, adminUserId: string, id: string) {
  const [changed] = await db.batch([
    {
      query: "UPDATE restock_subscriptions SET status = 'cancelled' WHERE id = ? AND status = 'active'",
      params: [id],
    },
    {
      query: `
        INSERT INTO admin_activity_log (id, admin_user_id, action, entity_type, entity_id, summary)
        SELECT ?, ?, 'updated', 'restock_subscription', ?, 'Cancelled a restock subscription.'
        WHERE changes() = 1
      `,
      params: [crypto.randomUUID(), adminUserId, id],
    },
    {
      query: `
        UPDATE restock_notification_jobs
        SET status = 'cancelled', lease_token = NULL, lease_expires_at = NULL
        WHERE subscription_id = ? AND status IN ('pending', 'processing') AND changes() = 1
      `,
      params: [id],
    },
  ]);
  return changed === 1;
}

const soldOutItems = `
  SELECT product.id AS product_id, NULL AS variant_id, product.name,
    NULL AS size, NULL AS color
  FROM products product
  WHERE product.is_active = 1 AND product.stock = 0
    AND NOT EXISTS (SELECT 1 FROM product_variants variant WHERE variant.product_id = product.id)
  UNION ALL
  SELECT product.id, variant.id, product.name, variant.size, variant.color_name
  FROM products product
  JOIN product_variants variant ON variant.product_id = product.id
  WHERE product.is_active = 1 AND variant.is_active = 1 AND variant.stock = 0
`;

export type AdminRestockTarget = {
  product_id: string;
  variant_id: string | null;
  name: string;
  size: string | null;
  color: string | null;
};

export async function listAdminRestockTargets(db: Db) {
  const rows = await db`
    WITH sold_out AS (
  SELECT product.id AS product_id, NULL AS variant_id, product.name,
    NULL AS size, NULL AS color
  FROM products product
  WHERE product.is_active = 1 AND product.stock = 0
    AND NOT EXISTS (SELECT 1 FROM product_variants variant WHERE variant.product_id = product.id)
  UNION ALL
  SELECT product.id, variant.id, product.name, variant.size, variant.color_name
  FROM products product
  JOIN product_variants variant ON variant.product_id = product.id
  WHERE product.is_active = 1 AND variant.is_active = 1 AND variant.stock = 0
    )
    SELECT * FROM sold_out ORDER BY name, product_id, color, size, variant_id LIMIT 101
  ` as AdminRestockTarget[];
  return { targets: rows.slice(0, 100), truncated: rows.length > 100 };
}

export async function createAdminRestockSubscription(
  db: Pick<Db, "batch">,
  adminUserId: string,
  input: { productId: string; variantId: string | null; email: string; requested: true },
) {
  if (input.requested !== true) throw new Error("Customer permission is required.");
  const id = crypto.randomUUID();
  const email = input.email.trim().toLowerCase();
  const [created] = await db.batch([
    {
      query: `
        INSERT INTO restock_subscriptions
          (id, product_id, variant_id, variant_key, user_id, email, email_key, status)
        SELECT ?, target.product_id, target.variant_id, COALESCE(target.variant_id, ''),
          NULL, ?, ?, 'active'
        FROM (${soldOutItems}) target
        WHERE target.product_id = ? AND target.variant_id IS ?
        ON CONFLICT(product_id, variant_key, email_key) DO NOTHING
      `,
      params: [id, email, email, input.productId, input.variantId],
    },
    {
      query: `
        INSERT INTO admin_activity_log (id, admin_user_id, action, entity_type, entity_id, summary)
        SELECT ?, ?, 'created', 'restock_subscription', ?, 'Created a requested restock subscription.'
        WHERE changes() = 1
      `,
      params: [crypto.randomUUID(), adminUserId, id],
    },
  ]);
  return created === 1 ? { id } : null;
}
