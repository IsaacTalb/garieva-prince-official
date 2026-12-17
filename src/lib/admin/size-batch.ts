import "server-only";
import { z } from "zod";
import type { DatabaseBatchStatement } from "@/lib/db/d1/client";

const size = z.strictObject({
  size: z.string().trim().min(1).max(50),
  initialStock: z.number().int().min(0).max(1_000_000),
  price: z.number().int().min(0).max(1_000_000_000).nullable(),
});
const group = z.strictObject({
  color: z.string().trim().max(50),
  colorHex: z.string().regex(/^#[0-9a-f]{6}$/i).toLowerCase().optional(),
  sizes: z.array(size).min(1).max(30),
});
export const sizeGroups = z.array(group).min(1).max(20).refine(groups => {
  const names = new Set<string>();
  let count = 0;
  for (const { color, colorHex, sizes } of groups) {
    const name = color.toLowerCase();
    if ((!name && (colorHex || groups.length > 1)) || names.has(name)) return false;
    names.add(name);
    count += sizes.length;
    if (new Set(sizes.map(row => row.size.toLowerCase())).size !== sizes.length) return false;
  }
  return count <= 100;
}, "Choose each color and size once, with up to 100 sizes per save.");

/** One INSERT for the complete grid. A collision (even a hidden size) saves
 * nothing. The same D1 transaction records the new IDs and starting stock.
 * Only a separate compare-and-set inventory edit can change existing stock.
 */
export function sizeBatch(
  productId: string, groups: z.infer<typeof sizeGroups>, actorId: string, active: boolean,
  productAuditId?: string,
): DatabaseBatchStatement[] {
  const rows = groups.flatMap(({ color, colorHex, sizes }) =>
    sizes.map(row => ({ ...row, color, colorHex, id: crypto.randomUUID(), audit: crypto.randomUUID() })));
  const values = JSON.stringify(rows);
  // JSON table parameters keep large color sets below the D1 bind limit.
  return [
    {
      query: `WITH incoming AS (
        SELECT value->>'id' AS id, value->>'color' AS color, value->>'colorHex' AS hex,
          value->>'size' AS size, value->>'initialStock' AS stock, value->>'price' AS price
        FROM json_each(?)
      )
      INSERT INTO product_variants (id,product_id,size,color_name,color_hex,price,is_active,stock)
      SELECT i.id,p.id,i.size,i.color,
        COALESCE((SELECT color_hex FROM product_variants WHERE product_id=p.id
          AND lower(trim(color_name))=lower(i.color) AND color_hex IS NOT NULL
          AND i.color<>'' ORDER BY id LIMIT 1),i.hex),
        i.price,?,i.stock
      FROM incoming i CROSS JOIN products p
      WHERE p.id=? AND p.catalog_removed_at IS NULL
        ${productAuditId ? "AND EXISTS (SELECT 1 FROM audit_logs WHERE id=?)" : ""}
        AND NOT EXISTS (
          SELECT 1 FROM product_variants v JOIN incoming incoming_size
          ON lower(trim(coalesce(v.color_name,'')))=lower(incoming_size.color)
          AND lower(trim(coalesce(v.size,'')))=lower(incoming_size.size)
          WHERE v.product_id=?
        )`,
      params: [values, Number(active), productId, ...(productAuditId ? [productAuditId] : []), productId],
    },
    {
      query: `INSERT INTO audit_logs (id,actor_user_id,entity_type,entity_id,action,after_json)
        SELECT j.value->>'audit',?, 'catalog_admin',v.id,'variant',
          json_object('productId',v.product_id,'size',v.size,'color',v.color_name,
            'colorHex',v.color_hex,'price',v.price,'active',v.is_active,'initialStock',v.stock)
        FROM json_each(?) j JOIN product_variants v ON v.id=(j.value->>'id') AND v.product_id=?`,
      params: [actorId, values, productId],
    },
  ];
}
