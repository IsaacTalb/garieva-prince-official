import "server-only";
import { z } from "zod";
import type { DatabaseBatchStatement, getDatabase } from "@/lib/db/d1/client";

export const catalogVisibilityInput = z.strictObject({
  resource: z.enum(["products", "categories"]),
  ids: z.array(z.string().min(1).max(255)).min(1).max(25),
  active: z.boolean(),
});

export async function setCatalogVisibility(
  db: Pick<ReturnType<typeof getDatabase>, "batch">,
  actor: string,
  input: z.infer<typeof catalogVisibilityInput>,
): Promise<number> {
  const table = input.resource === "products" ? "products" : "categories";
  const kind = table === "products" ? "product" : "category";
  const flag = Number(input.active);
  const editable = input.resource === "products" ? " AND catalog_removed_at IS NULL" : "";
  const summary = input.active ? "Made visible: " : "Hid from the storefront: ";
  const statements: DatabaseBatchStatement[] = [];
  for (const id of new Set(input.ids)) {
    statements.push(
      {
        query: `INSERT INTO audit_logs (id,actor_user_id,entity_type,entity_id,action,before_json,after_json)
                SELECT ?, ?, ?, id, 'visibility_updated', json_object('active', is_active), json_object('active', ?)
                FROM ${table} WHERE id = ? AND is_active <> ?${editable}`,
        params: [crypto.randomUUID(), actor, kind, flag, id, flag],
      },
      {
        query: `INSERT INTO admin_activity_log (id,admin_user_id,action,entity_type,entity_id,summary)
                SELECT ?, ?, 'updated', ?, id, ? || name FROM ${table} WHERE id = ? AND is_active <> ?${editable}`,
        params: [crypto.randomUUID(), actor, kind, summary, id, flag],
      },
      {
        query: `UPDATE ${table} SET is_active = ?, updated_at = datetime('now') WHERE id = ? AND is_active <> ?${editable}`,
        params: [flag, id, flag],
      },
    );
  }
  const changes = await db.batch(statements);
  return changes.reduce((sum, count, index) => sum + (index % 3 === 2 ? count : 0), 0);
}
