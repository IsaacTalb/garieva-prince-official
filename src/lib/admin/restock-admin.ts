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
