export type RestockSubscription = {
  id: string;
  product_id: string;
  variant_id?: string | null;
  user_id?: string | null;
  email: string;
  status: string;
  created_at: string;
  notified_at?: string | null;
};

type SubscriptionDatabase = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>;

export async function createSubscriptionUsingDatabase(
  db: SubscriptionDatabase,
  {
    email,
    productId,
    variantId,
    userId,
  }: {
    email: string;
    productId: string;
    variantId?: string | null;
    userId?: string | null;
  },
): Promise<RestockSubscription | null> {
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
              AND variant.is_active = 1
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
