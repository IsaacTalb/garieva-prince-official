import "server-only";
import { z } from "zod";
import type { getDatabase } from "@/lib/db/d1/client";

export const catalogRemoveSchema = z.strictObject({
  resource: z.enum(["products", "categories", "drops", "collections"]),
  id: z.string().trim().min(1).max(255),
});

const pendingCheckout = `SELECT 1 FROM order_items item
  JOIN orders ON orders.id=item.order_id AND orders.status='pending'
  JOIN checkout_orders checkout ON checkout.order_id=orders.id
  WHERE item.product_id=products.id`;
const statements = {
  products: `UPDATE products
    SET is_active=0, catalog_removed_at=datetime('now'), updated_at=datetime('now')
    WHERE id=? AND catalog_removed_at IS NULL AND stock=0
    AND NOT EXISTS (SELECT 1 FROM product_variants WHERE product_id=products.id AND stock>0)
    AND NOT EXISTS (${pendingCheckout})`,
  categories: `DELETE FROM categories WHERE id=? AND is_active=0
    AND NOT EXISTS (SELECT 1 FROM categories AS child WHERE child.parent_id=categories.id)`,
  drops: "UPDATE drops SET status='archived', deleted_at=datetime('now'), updated_at=datetime('now') WHERE id=? AND deleted_at IS NULL",
  collections: `UPDATE collections SET status='archived', deleted_at=datetime('now'), updated_at=datetime('now')
    WHERE id=? AND deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM drops WHERE collection_id=collections.id AND deleted_at IS NULL)`,
} as const;
const entities = { products: "product", categories: "category", drops: "drop", collections: "collection" } as const;

export async function getProductRemovalBlocker(db: ReturnType<typeof getDatabase>, id: string) {
  const [product] = await db`
    SELECT stock, catalog_removed_at,
      (SELECT COUNT(*) FROM product_variants WHERE product_id=products.id AND stock>0) AS stocked_variants,
      EXISTS (SELECT 1 FROM order_items item
        JOIN orders ON orders.id=item.order_id AND orders.status='pending'
        JOIN checkout_orders checkout ON checkout.order_id=orders.id
        WHERE item.product_id=products.id) AS has_pending_checkout
    FROM products WHERE id=${id}
  `;
  if (!product || product.catalog_removed_at) return "This product was already removed or no longer exists.";
  if (Number(product.has_pending_checkout) === 1) return "Resolve the pending checkout for this product before deleting. A cancellation can return its stock.";
  const variants = Number(product.stocked_variants);
  if (Number(product.stock) > 0 && variants > 0) {
    return "Set the product stock and all stocked color/size quantities to zero before deleting.";
  }
  if (Number(product.stock) > 0) return "Set the product stock to zero before deleting.";
  if (variants > 0) return `Set stock to zero for the ${variants} color/size ${variants === 1 ? "variant" : "variants"} still in stock. Hidden variants count too.`;
  return "The stock changed while removing the product. Refresh and try again.";
}

export async function removeCatalogRecord(
  db: Pick<ReturnType<typeof getDatabase>, "batch"> & ((strings: TemplateStringsArray, ...values: unknown[]) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>),
  user: string,
  { resource, id }: z.infer<typeof catalogRemoveSchema>,
) {
  const entity = entities[resource];
  const archived = resource !== "categories";
  let query: string = statements[resource];
  if (resource === "categories") {
    const columns = new Set((await db`PRAGMA table_info(products)`).map(column => column.name));
    for (const column of ["category_id", "parent_category_id"]) {
      if (columns.has(column)) query += ` AND NOT EXISTS (SELECT 1 FROM products WHERE ${column}=categories.id)`;
    }
  }
  const [changed] = await db.batch([
    { query, params: [id] },
    {
      query: `INSERT INTO admin_activity_log(id,admin_user_id,action,entity_type,entity_id,summary)
        SELECT ?,?,'deleted',?,?,? WHERE changes() > 0`,
      params: [crypto.randomUUID(), user, entity, id, resource === "products" ? "Removed product from the catalog and preserved its history." :
        archived ? `Archived ${entity} from the catalog.` : `Deleted unused ${entity}.`],
    },
  ]);
  return changed === 1 ? { entity, archived } : null;
}
