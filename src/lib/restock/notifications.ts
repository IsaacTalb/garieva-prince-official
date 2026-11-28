import type { DatabaseBatchStatement } from "@/lib/db/d1/client";

export type RestockDatabase = ((
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>) & {
  batch(statements: DatabaseBatchStatement[]): Promise<number[]>;
};

export type RestockNotification = {
  id: string;
  subscriptionId: string;
  email: string;
  productName: string;
  productSlug: string;
  variantLabel: string | null;
  unsubscribeToken: string;
};

type ClaimedRestockNotification = Omit<RestockNotification, "unsubscribeToken"> & {
  attempt_count: number;
};

export type RestockDispatchResult = {
  claimed: number;
  sent: number;
  failed: number;
  cancelled: number;
};

export async function dispatchRestockNotifications(
  database: RestockDatabase,
  {
    sendEmail,
    createUnsubscribeToken,
    batchSize = 25,
  }: {
    sendEmail: (notification: RestockNotification) => Promise<void>;
    createUnsubscribeToken: (subscriptionId: string) => Promise<string>;
    batchSize?: number;
  },
): Promise<RestockDispatchResult> {
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100) {
    throw new RangeError("Restock dispatch batch size must be from 1 to 100.");
  }

  const leaseToken = crypto.randomUUID();
  const rows = await database`
    UPDATE restock_notification_jobs
    SET status = 'processing',
        attempt_count = attempt_count + 1,
        lease_token = ${leaseToken},
        lease_expires_at = datetime('now', '+5 minutes')
    WHERE id IN (
      SELECT job.id
      FROM restock_notification_jobs AS job
      JOIN restock_subscriptions AS subscription
        ON subscription.id = job.subscription_id
      WHERE subscription.status = 'active'
        AND (
          (job.status = 'pending' AND job.next_attempt_at <= datetime('now'))
          OR
          (job.status = 'processing' AND job.lease_expires_at <= datetime('now'))
        )
      ORDER BY job.created_at, job.id
      LIMIT ${batchSize}
    )
    RETURNING id, subscription_id, email, product_name, product_slug,
      variant_label, attempt_count
  `;
  const result: RestockDispatchResult = {
    claimed: rows.length,
    sent: 0,
    failed: 0,
    cancelled: 0,
  };

  for (const row of rows) {
    const job = parseClaimedNotification(row);
    const [activeSubscription] = await database`
      SELECT id
      FROM restock_subscriptions
      WHERE id = ${job.subscriptionId} AND status = 'active'
      LIMIT 1
    `;

    if (!activeSubscription) {
      await database`
        UPDATE restock_notification_jobs
        SET status = 'cancelled', lease_token = NULL, lease_expires_at = NULL
        WHERE id = ${job.id} AND lease_token = ${leaseToken}
      `;
      result.cancelled += 1;
      continue;
    }

    try {
      await sendEmail({
        ...job,
        unsubscribeToken: await createUnsubscribeToken(job.subscriptionId),
      });
    } catch {
      const retryMinutes = Math.min(60, 2 ** Math.max(job.attempt_count - 1, 0));
      const status = job.attempt_count >= 8 ? "failed" : "pending";
      await database`
        UPDATE restock_notification_jobs
        SET status = ${status},
            next_attempt_at = datetime('now', ${`+${retryMinutes} minutes`}),
            lease_token = NULL,
            lease_expires_at = NULL,
            last_error = 'delivery_failed'
        WHERE id = ${job.id} AND lease_token = ${leaseToken}
      `;
      console.error("Restock email delivery failed.", {
        notificationId: job.id,
        attemptCount: job.attempt_count,
      });
      result.failed += 1;
      continue;
    }

    await database.batch([
      {
        query: `
          UPDATE restock_notification_jobs
          SET status = 'sent', sent_at = datetime('now'),
              lease_token = NULL, lease_expires_at = NULL, last_error = NULL
          WHERE id = ? AND lease_token = ?
        `,
        params: [job.id, leaseToken],
      },
      {
        query: `
          UPDATE restock_subscriptions
          SET status = 'notified', notified_at = datetime('now')
          WHERE id = ? AND status = 'active'
        `,
        params: [job.subscriptionId],
      },
      {
        query: `
          UPDATE restock_notification_jobs
          SET status = 'cancelled'
          WHERE subscription_id = ? AND id != ? AND status = 'pending'
        `,
        params: [job.subscriptionId, job.id],
      },
    ]);
    result.sent += 1;
  }

  return result;
}

function parseClaimedNotification(
  row: Record<string, unknown>,
): ClaimedRestockNotification {
  const required = [
    "id",
    "subscription_id",
    "email",
    "product_name",
    "product_slug",
    "attempt_count",
  ] as const;
  if (required.some((key) => row[key] == null)) {
    throw new TypeError("Invalid restock notification job data.");
  }

  return {
    id: String(row.id),
    subscriptionId: String(row.subscription_id),
    email: String(row.email),
    productName: String(row.product_name),
    productSlug: String(row.product_slug),
    variantLabel: row.variant_label == null ? null : String(row.variant_label),
    attempt_count: Number(row.attempt_count),
  };
}
