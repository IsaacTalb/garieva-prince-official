import { adminError, adminMutation } from "@/lib/admin/api-response";
import { z } from "zod";
import { allocateCatalogHandleSql, catalogHandleBase } from "@/lib/admin/catalog-handle";
import { requireAdminCapability } from "@/lib/auth/admin-capabilities";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";

const identifier = z.string().min(1).max(255);
const stock = z.number().int().min(0).max(1_000_000);
const operation = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("product_stock"), id: identifier, stock }),
  z.strictObject({ action: z.literal("variant_stock"), id: identifier, stock }),
  z.strictObject({
    action: z.literal("create_category"),
    name: z.string().trim().min(1).max(100),
    slug: z.string().max(100).optional(),
  }),
]);

export async function POST(request: Request) {
  try {
    const parsed = operation.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return adminError("Check the submitted details.", 400);

    const input = parsed.data;
    const admin = input.action === "create_category" ? await requireAdmin() : await requireAdminCapability("stock:write");
    const db = getDatabase();
    if (input.action === "create_category") {
      const categoryId = crypto.randomUUID();
      const [created] = await db.batch([
        {
          query: `${allocateCatalogHandleSql("categories")} INSERT INTO categories (id, name, slug) SELECT ?, ?, handle FROM available_handle`,
          params: [catalogHandleBase(input.name), categoryId, input.name],
        },
        {
          query: `
            INSERT INTO audit_logs (id, actor_user_id, entity_type, entity_id, action, after_json)
            SELECT ?, ?, 'category', id, 'category_created', json_object('name', name, 'slug', slug) FROM categories WHERE id = ?
          `,
          params: [crypto.randomUUID(), admin.id, categoryId],
        },
      ]);
      if (!created) return adminError("Could not allocate a URL handle for this category.", 409);
      return adminMutation({
        admin_user_id: admin.id, action: "created", entity_type: "category", entity_id: categoryId,
        summary: "Created a catalog category.",
      }, "Category created.", { id: categoryId });
    } else {
      // The table comes exclusively from the validated action, never from client-supplied SQL.
      const table = input.action === "product_stock" ? "products" : "product_variants";
      const editable = table === "products" ? "catalog_removed_at IS NULL" :
        "EXISTS (SELECT 1 FROM products WHERE id=product_variants.product_id AND catalog_removed_at IS NULL)";
      const [, updated] = await db.batch([
        {
          query: `
            INSERT INTO audit_logs (id, actor_user_id, entity_type, entity_id, action, before_json, after_json)
            SELECT ?, ?, ?, id, 'stock_updated', json_object('stock', stock), json_object('stock', ?)
            FROM ${table} WHERE id = ? AND ${editable}
          `,
          params: [crypto.randomUUID(), admin.id, input.action, input.stock, input.id],
        },
        { query: `UPDATE ${table} SET stock = ? WHERE id = ? AND ${editable}`, params: [input.stock, input.id] },
      ]);
      if (updated !== 1) return adminError("That stock record was not found.", 404);
    }

    return adminMutation({
      admin_user_id: admin.id, action: "updated",
      entity_type: input.action === "product_stock" ? "product" : "variant",
      entity_id: input.id, summary: "Updated catalog stock.",
    }, "Stock updated.", { id: input.id });
  } catch (error) {
    if (error instanceof AccessError) return adminError(error.message, error.status);
    console.error("Admin operation failed.");
    return adminError("The change could not be saved.", 500);
  }
}
