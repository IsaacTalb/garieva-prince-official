import "server-only";
import { getDatabase } from "./client";
import {
  createSubscriptionUsingDatabase,
  type RestockSubscription,
} from "./create_restock_subscription";

/**
 * Get active subscriptions for a specific product/variant
 */
export async function getProductSubscriptions({
  productId,
  variantId,
}: {
  productId: string;
  variantId?: string | null;
}): Promise<RestockSubscription[]> {
  const db = getDatabase();

  const rows = variantId
    ? await db`
        SELECT * FROM restock_subscriptions
        WHERE product_id = ${productId}
          AND variant_id = ${variantId}
          AND status = 'active'
        ORDER BY created_at
      `
    : await db`
        SELECT * FROM restock_subscriptions
        WHERE product_id = ${productId}
          AND variant_id IS NULL
          AND status = 'active'
        ORDER BY created_at
      `;

  return rows.map((row) => ({ ...row }));
}

/**
 * Get all active subscriptions (admin)
 */
export async function getAllActiveSubscriptions(): Promise<RestockSubscription[]> {
  const db = getDatabase();
  
  const rows = await db`
    SELECT * FROM restock_subscriptions
    WHERE status = 'active'
    ORDER BY created_at ASC
  `;
  
  return rows.map(row => ({ ...row }));
}

/**
 * Create a new back-in-stock subscription
 */
export async function createSubscription({
  email,
  productId,
  variantId,
  userId,
}: {
  email: string;
  productId: string;
  variantId?: string | null;
  userId?: string | null;
}): Promise<RestockSubscription | null> {
  return createSubscriptionUsingDatabase(getDatabase(), { email, productId, variantId, userId });
}

/**
 * Cancel a subscription
 */
export async function cancelSubscription({
  productId,
  variantId,
  email,
}: {
  productId: string;
  variantId?: string | null;
  email: string;
}): Promise<boolean> {
  const db = getDatabase();
  const [result] = await db`
    UPDATE restock_subscriptions
    SET status = 'cancelled'
    WHERE product_id = ${productId}
      AND variant_key = ${variantId ?? ""}
      AND email_key = lower(${email})
      AND status = 'active'
    RETURNING id
  `;
  if (!result) return false;
  await db`
    UPDATE restock_notification_jobs
    SET status = 'cancelled'
    WHERE subscription_id = ${result.id} AND status IN ('pending', 'processing')
  `;
  return true;
}

export async function cancelSubscriptionById(subscriptionId: string): Promise<boolean> {
  const db = getDatabase();
  const [result] = await db`
    UPDATE restock_subscriptions
    SET status = 'cancelled'
    WHERE id = ${subscriptionId} AND status = 'active'
    RETURNING id
  `;
  if (!result) return false;
  await db`
    UPDATE restock_notification_jobs
    SET status = 'cancelled'
    WHERE subscription_id = ${subscriptionId}
      AND status IN ('pending', 'processing')
  `;
  return true;
}

/**
 * Remove a subscription entirely
 */
export async function removeSubscription({
  productId,
  variantId,
  email,
}: {
  productId: string;
  variantId?: string | null;
  email: string;
}): Promise<boolean> {
  const db = getDatabase();
  const [result] = await db`
    DELETE FROM restock_subscriptions
    WHERE product_id = ${productId}
      AND variant_key = ${variantId ?? ""}
      AND email_key = lower(${email})
    RETURNING id
  `;
  return !!result;
}

/**
 * Mark a subscription as notified after sending email
 */
export async function markAsNotified({
  productId,
  variantId,
  email,
}: {
  productId: string;
  variantId?: string | null;
  email: string;
}): Promise<boolean> {
  const db = getDatabase();
  const [result] = await db`
    UPDATE restock_subscriptions
    SET status = 'notified', notified_at = datetime('now')
    WHERE product_id = ${productId}
      AND variant_key = ${variantId ?? ""}
      AND email_key = lower(${email})
      AND status = 'active'
    RETURNING id
  `;
  return !!result;
}

/**
 * Check if an email is subscribed to a product's back-in-stock notifications
 */
export async function isSubscribed({
  productId,
  variantId,
  email,
}: {
  productId: string;
  variantId?: string | null;
  email: string;
}): Promise<boolean> {
  const db = getDatabase();
  
  const [result] = await db`
    SELECT 1 FROM restock_subscriptions
    WHERE product_id = ${productId}
      AND variant_key = ${variantId ?? ""}
      AND email_key = lower(${email})
      AND status = 'active'
    LIMIT 1
  `;
  
  return !!result;
}

/**
 * Get subscription details for a specific email
 */
export async function getSubscription({
  productId,
  variantId,
  email,
}: {
  productId: string;
  variantId?: string | null;
  email: string;
}): Promise<RestockSubscription | null> {
  const db = getDatabase();
  
  const [result] = await db`
    SELECT * FROM restock_subscriptions
    WHERE product_id = ${productId}
      AND variant_key = ${variantId ?? ""}
      AND email_key = lower(${email})
    LIMIT 1
  `;
  
  return result ? { ...result } : null;
}

/**
 * Bulk unsubscribe for a product/variant
 */
export async function bulkUnsubscribe({
  productId,
  variantId,
}: {
  productId: string;
  variantId?: string | null;
}): Promise<void> {
  const db = getDatabase();
  await db`
    UPDATE restock_subscriptions
    SET status = 'cancelled'
    WHERE product_id = ${productId}
      AND variant_key = ${variantId ?? ""}
      AND status = 'active'
  `;
  await db`
    UPDATE restock_notification_jobs
    SET status = 'cancelled'
    WHERE product_id = ${productId}
      AND (
        (variant_id IS NULL AND ${variantId ?? null} IS NULL)
        OR variant_id = ${variantId ?? null}
      )
      AND status IN ('pending', 'processing')
  `;
}

/**
 * Delete all subscriptions for a product/variant (admin)
 */
export async function deleteProductSubscriptions({
  productId,
  variantId,
}: {
  productId: string;
  variantId?: string | null;
}): Promise<void> {
  const db = getDatabase();
  await db`
    DELETE FROM restock_subscriptions
    WHERE product_id = ${productId}
      AND variant_key = ${variantId ?? ""}
  `;
}