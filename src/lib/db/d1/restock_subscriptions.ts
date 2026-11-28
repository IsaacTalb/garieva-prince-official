import "server-only";
import { getDatabase } from "./client";

type RestockSubscription = {
  id: string;
  product_id: string;
  variant_id?: string | null;
  user_id?: string | null;
  email: string;
  status: string;
  created_at: string;
  notified_at?: string | null;
};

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
  const db = getDatabase();

  const normalizedEmail = email.trim().toLowerCase();
  const normalizedVariantId = variantId ?? null;
  const [result] = await db`
    INSERT INTO restock_subscriptions
      (id, product_id, variant_id, variant_key, user_id, email, email_key, status)
    SELECT
      ${crypto.randomUUID()}, ${productId}, ${normalizedVariantId},
      COALESCE(${normalizedVariantId}, ''), ${userId ?? null},
      ${normalizedEmail}, ${normalizedEmail}, 'active'
    WHERE EXISTS (
      SELECT 1
      FROM products AS product
      WHERE product.id = ${productId}
        AND product.is_active = 1
        AND (
          (
            ${normalizedVariantId} IS NULL
            AND product.stock = 0
            AND NOT EXISTS (
              SELECT 1 FROM product_variants
              WHERE product_id = product.id
            )
          )
          OR EXISTS (
            SELECT 1 FROM product_variants AS variant
            WHERE variant.id = ${normalizedVariantId}
              AND variant.product_id = product.id
              AND variant.stock = 0
          )
        )
    )
    ON CONFLICT(product_id, variant_key, email_key) DO UPDATE SET
      user_id = excluded.user_id,
      status = 'active',
      notified_at = NULL
    RETURNING id, product_id, variant_id, user_id, email, status,
      created_at, notified_at
  `;

  return result ? (result as RestockSubscription) : null;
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