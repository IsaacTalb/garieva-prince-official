import "server-only";
import { sizeBatch, sizeGroups } from "./size-batch";
import { z } from "zod";
import { allocateCatalogHandleSql, catalogHandleBase } from "./catalog-handle";
import type { getDatabase, DatabaseBatchStatement } from "@/lib/db/d1/client";

const id = z.string().min(1).max(255);
const name = z.string().trim().min(1).max(100);
const slug = z.string().max(100).optional(); // Legacy clients may send it; never write it.
const description = z.string().trim().max(2000);
const money = z.number().int().min(0).max(1_000_000_000);
const campaign = z.enum(["collections", "drops"]);
const campaignStatus = z.enum(["draft", "published", "scheduled", "active", "closed", "archived"]);

export const catalogAdminInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("campaign"), table: campaign, id: id.optional(), name, slug, description, status: campaignStatus, opensAt: z.iso.datetime().optional() })
    .refine((entry) => entry.table === "drops" || ["draft", "published", "archived"].includes(entry.status), "Collections can only be draft, published, or archived.")
    .refine((entry) => entry.table === "collections" || Boolean(entry.opensAt), "Drops require a release date."),
  z.strictObject({ action: z.literal("assignment"), table: campaign, id, productId: id, remove: z.boolean() }),
  z.strictObject({ action: z.literal("product"), id: id.optional(), name, slug, description, price: money, active: z.boolean(), groups: sizeGroups.optional() })
    .refine(entry => !entry.id || !entry.groups, "Use Add sizes on an existing product."),
  z.strictObject({ action: z.literal("add_sizes"), productId: id, groups: sizeGroups, active: z.boolean() }),
  z.strictObject({ action: z.literal("variant"), id: id.optional(), productId: id, size: z.string().trim().max(50), color: z.string().trim().max(50), colorHex: z.string().regex(/^#[0-9a-f]{6}$/i).transform(value => value.toLowerCase()).optional(), price: money.nullable(), initialStock: z.number().int().min(0).max(1_000_000).optional(), active: z.boolean() }).refine(input => !input.colorHex || Boolean(input.color), "Name the colorway before selecting a swatch.")
    .refine(input => !input.id || input.initialStock === undefined, "Use inventory to change an existing quantity."),
  z.strictObject({ action: z.literal("category"), id, name, slug, active: z.boolean() }),
  z.strictObject({ action: z.literal("delete_variant"), id }),
  z.strictObject({ action: z.literal("grant_role"), email: z.string().trim().toLowerCase().pipe(z.email()), role: z.enum(["admin", "manager"]) }),
  z.strictObject({ action: z.literal("revoke_role"), id }),
]);

export async function saveCatalogOperation(
  db: Pick<ReturnType<typeof getDatabase>, "batch">,
  actorId: string,
  input: z.infer<typeof catalogAdminInput>,
  newRecordId = crypto.randomUUID(),
) {
  const recordId = "id" in input && input.id ? input.id : newRecordId;
  if (input.action === "add_sizes") {
    const [added] = await db.batch(sizeBatch(input.productId, input.groups, actorId, input.active));
    return added === input.groups.reduce((count, group) => count + group.sizes.length, 0);
  }
  let statement: DatabaseBatchStatement;
  switch (input.action) {
    case "campaign": {
      const table = input.table;
      const status = input.status;
      const isDrop = table === "drops";
      const values = [input.name, input.description, status, ...(isDrop ? [input.opensAt] : [])];
      statement = input.id ? {
        query: `UPDATE ${table} SET name=?, description=?, status=?${isDrop ? ", opens_at=?" : ""}, updated_at=datetime('now') WHERE id=? AND deleted_at IS NULL`,
        params: [...values, recordId],
      } : {
        query: `${allocateCatalogHandleSql(table)} INSERT INTO ${table} (id,name,slug,description,status${isDrop ? ",opens_at" : ""}) SELECT ?,?,handle,?,?${isDrop ? ",?" : ""} FROM available_handle`,
        params: [catalogHandleBase(input.name), recordId, ...values],
      };
      break;
    }
    case "assignment": {
      const column = input.table === "collections" ? "collection_id" : "drop_id";
      const table = input.table === "collections" ? "collection_products" : "drop_products";
      statement = input.remove ? {
        query: `DELETE FROM ${table} WHERE ${column} = ? AND product_id = ?`, params: [recordId, input.productId],
      } : {
        query: `INSERT INTO ${table} (${column},product_id) SELECT campaign.id,product.id FROM ${input.table} campaign CROSS JOIN products product WHERE campaign.id=? AND campaign.deleted_at IS NULL AND product.id=? AND product.catalog_removed_at IS NULL ON CONFLICT DO NOTHING`,
        params: [recordId, input.productId],
      };
      break;
    }
    case "product":
      statement = input.id ? {
        query: "UPDATE products SET name=?, description=?, price=?, is_active=?, updated_at=datetime('now') WHERE id=? AND catalog_removed_at IS NULL",
        params: [input.name, input.description, input.price, Number(input.active), recordId],
      } : {
        query: `${allocateCatalogHandleSql("products")} INSERT INTO products (id,name,slug,description,price,is_active) SELECT ?,?,handle,?,?,? FROM available_handle`,
        params: [catalogHandleBase(input.name), recordId, input.name, input.description, input.price, Number(input.active)],
      };
      break;
    case "variant": {
      // A blank override inherits the stored swatch for the selected colorway.
      const inherit = `(SELECT color_hex FROM product_variants
        WHERE product_id=? AND lower(trim(color_name))=lower(?)
        AND trim(color_name)<>'' AND color_hex IS NOT NULL
        ORDER BY id LIMIT 1)`;
      const sameCombination = `lower(trim(COALESCE(size,'')))=lower(?) AND lower(trim(COALESCE(color_name,'')))=lower(?)`;
      const conflicting = `SELECT 1 FROM product_variants WHERE product_id=? AND ${sameCombination}`;
      statement = input.id ? {
        query: `UPDATE product_variants SET size=?, color_name=?, color_hex=COALESCE(?, ${inherit}), price=?, is_active=?
          WHERE id=? AND product_id=? AND ((${sameCombination}) OR NOT EXISTS (${conflicting} AND id<>?))
          AND EXISTS (SELECT 1 FROM products WHERE id=product_variants.product_id AND catalog_removed_at IS NULL)`,
        params: [input.size, input.color, input.colorHex ?? null, input.productId, input.color, input.price, Number(input.active), recordId, input.productId,
          input.size, input.color, input.productId, input.size, input.color, recordId],
      } : {
        query: `INSERT INTO product_variants (id,product_id,size,color_name,color_hex,price,is_active,stock)
          SELECT ?,id,?,?,COALESCE(?, ${inherit}),?,?,? FROM products WHERE id=? AND catalog_removed_at IS NULL AND NOT EXISTS (${conflicting})`,
        params: [recordId, input.size, input.color, input.colorHex ?? null, input.productId, input.color, input.price, Number(input.active),
          input.initialStock ?? 0, input.productId, input.productId, input.size, input.color],
      };
      break;
    }
    case "category":
      statement = {
        query: "UPDATE categories SET name=?, is_active=?, updated_at=datetime('now') WHERE id=?",
        params: [input.name, Number(input.active), recordId],
      };
      break;
    case "delete_variant":
      statement = {
        query: `DELETE FROM product_variants WHERE id=? AND stock=0
          AND EXISTS (SELECT 1 FROM products WHERE id=product_variants.product_id AND catalog_removed_at IS NULL)
          AND NOT EXISTS (SELECT 1 FROM order_items WHERE variant_id=product_variants.id)
          AND NOT EXISTS (SELECT 1 FROM product_items WHERE variant_id=product_variants.id)
          AND NOT EXISTS (SELECT 1 FROM restock_subscriptions WHERE variant_id=product_variants.id)
          AND NOT EXISTS (SELECT 1 FROM cart_items WHERE variant_id=product_variants.id)
          AND NOT EXISTS (
            SELECT 1 FROM audit_logs
            WHERE entity_id=product_variants.id
              AND entity_type IN ('catalog_admin','variant_stock')
          )`,
        params: [recordId],
      };
      break;
    case "grant_role":
      statement = {
        query: `INSERT INTO admins (id,user_id,role)
          SELECT ?,candidate.id,? FROM users candidate
          WHERE lower(candidate.email)=? AND candidate.email_verified_at IS NOT NULL
            AND EXISTS (SELECT 1 FROM admins actor WHERE actor.user_id=? AND actor.role='super_admin')
          ON CONFLICT(user_id) DO NOTHING`,
        params: [recordId, input.role, input.email, actorId],
      };
      break;
    case "revoke_role":
      statement = {
        query: `DELETE FROM admins WHERE id=? AND user_id != ? AND role IN ('admin','manager')
          AND EXISTS (SELECT 1 FROM admins actor WHERE actor.user_id=? AND actor.role='super_admin')`,
        params: [recordId, actorId, actorId],
      };
      break;
  }

  const auditDetails = (() => {
    switch (input.action) {
      case "campaign": return { table: input.table, name: input.name, status: input.status, opensAt: input.opensAt ?? null };
      case "assignment": return { table: input.table, productId: input.productId, removed: input.remove };
      case "product": return { name: input.name, description: input.description, price: input.price, active: input.active };
      case "variant": return { productId: input.productId, size: input.size, color: input.color, colorHex: input.colorHex ?? null, price: input.price, active: input.active, ...(!input.id ? { initialStock: input.initialStock ?? 0 } : {}) };
      case "category": return { name: input.name, active: input.active };
      case "delete_variant": return { deleted: true };
      case "grant_role": return { email: input.email, role: input.role };
      case "revoke_role": return { revoked: true };
    }
  })();

  const handleTable = input.action === "product" ? "products" : input.action === "category" ? "categories" :
    input.action === "campaign" ? input.table : null;
  const auditJson = handleTable ? `json_set(?, '$.slug', (SELECT slug FROM ${handleTable} WHERE id = ?))` : "?";
  const auditId = crypto.randomUUID();
  const [changed] = await db.batch([
    statement,
    {
      query: `INSERT INTO audit_logs (id,actor_user_id,entity_type,entity_id,action,after_json)
        SELECT ?,?, 'catalog_admin', ?, ?, ${auditJson} WHERE changes() > 0`,
      params: [auditId, actorId, recordId, input.action, JSON.stringify(auditDetails), ...(handleTable ? [recordId] : [])],
    },
    ...(input.action === "product" && input.groups
      ? sizeBatch(recordId, input.groups, actorId, true, auditId) : []),
    ...(input.action === "variant" && input.colorHex ? [{
      query: `UPDATE product_variants SET color_hex=?
        WHERE product_id=? AND lower(trim(color_name))=lower(?) AND color_hex IS NOT ?
          AND EXISTS (SELECT 1 FROM audit_logs WHERE id=?)`,
      params: [input.colorHex, input.productId, input.color, input.colorHex, auditId],
    }] : []),
  ]);
  return changed === 1;
}
