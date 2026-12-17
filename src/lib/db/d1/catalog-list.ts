import "server-only";

type Row = Record<string, unknown>;
type Query = (sql: TemplateStringsArray, ...values: unknown[]) => Row[] | Promise<Row[]>;

/** Page products first, then use idx_variants_product for those products only.
 * A parent stock count is usable only when the product has no variant records.
 * This is a public display hint, never an authorization to order. */
export async function listCatalogPage(db: Query, term: string, limit: number, offset: number) {
  return db`
    SELECT id, name, slug, description, MIN(offer) AS low, MAX(offer) AS high
    FROM (
      SELECT p.id, p.name, p.slug, p.description, p.created_at,
        CASE
          WHEN v.id IS NULL AND p.stock > 0 THEN p.price
          WHEN v.is_active = 1 AND v.stock > 0 THEN COALESCE(v.price, p.price)
        END AS offer
      FROM (
        SELECT id, name, slug, COALESCE(description, '') AS description, created_at, stock, price
        FROM products
        WHERE is_active = 1
          AND (
            ${term} = ''
            OR lower(name) LIKE lower(${"%" + term + "%"})
            OR lower(COALESCE(description, '')) LIKE lower(${"%" + term + "%"})
          )
        ORDER BY created_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      ) p LEFT JOIN product_variants v ON v.product_id = p.id
    )
    GROUP BY id
    ORDER BY created_at DESC, id DESC
  `;
}

export function catalogPriceLabel({ low, high }: Row) {
  if (typeof low !== "number") return "Sold out";
  return `${low === high ? "" : "From "}${low.toLocaleString("en-US")} MMK`;
}
