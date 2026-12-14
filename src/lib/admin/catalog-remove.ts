import "server-only";
import { z } from "zod";
import type { getDatabase } from "@/lib/db/d1/client";

export const catalogRemoveSchema = z.strictObject({
  resource: z.enum(["products", "categories", "drops", "collections"]),
  id: z.string().trim().min(1).max(255),
});

const productDependencies = [
  "product_variants", "product_items", "order_items", "cart_items", "restock_subscriptions",
  "restock_notification_jobs", "product_media", "product_media_staging", "product_images",
  "product_size_charts", "collection_products", "drop_products",
] as const;
const statements = {
  products: `DELETE FROM products WHERE id=? AND stock=0 AND is_active=0
    ${productDependencies.map(table => `AND NOT EXISTS (SELECT 1 FROM ${table} WHERE product_id=products.id)`).join(" ")}`,
  categories: `DELETE FROM categories WHERE id=? AND is_active=0
    AND NOT EXISTS (SELECT 1 FROM categories AS child WHERE child.parent_id=categories.id)`,
  drops: "UPDATE drops SET status='archived', deleted_at=datetime('now'), updated_at=datetime('now') WHERE id=? AND deleted_at IS NULL",
  collections: `UPDATE collections SET status='archived', deleted_at=datetime('now'), updated_at=datetime('now')
    WHERE id=? AND deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM drops WHERE collection_id=collections.id AND deleted_at IS NULL)`,
} as const;
const entities = { products: "product", categories: "category", drops: "drop", collections: "collection" } as const;

export async function removeCatalogRecord(
  db: Pick<ReturnType<typeof getDatabase>, "batch"> & ((strings: TemplateStringsArray, ...values: unknown[]) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>),
  user: string,
  { resource, id }: z.infer<typeof catalogRemoveSchema>,
) {
  const entity = entities[resource];
  const archived = resource === "drops" || resource === "collections";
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
      params: [crypto.randomUUID(), user, entity, id, archived ? `Archived ${entity} from the catalog.` : `Deleted unused ${entity}.`],
    },
  ]);
  return changed === 1 ? { entity, archived } : null;
}
