import { adminError, adminMutation } from "@/lib/admin/api-response";
import { operation, savePackingLabel, saveStock } from "@/lib/admin/workspace-operations";
import { allocateCatalogHandleSql, catalogHandleBase } from "@/lib/admin/catalog-handle";
import { requireAdminCapability } from "@/lib/auth/admin-capabilities";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";

export async function POST(request: Request) {
  try {
    const parsed = operation.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return adminError("Check the submitted details.", 400);

    const input = parsed.data;
    if (input.action === "tracking") {
      const admin = await requireAdminCapability("fulfillment:manage");
      if (!await savePackingLabel(getDatabase(), admin.id, input)) {
        return adminError("This order changed or is not ready to pack. Reload before editing tracking.", 409);
      }
      return adminMutation({
        admin_user_id: admin.id, action: "updated", entity_type: "order", entity_id: input.id,
        summary: "Recorded tracking during packing.",
      }, "Tracking saved. Order not marked shipped.", { id: input.id });
    }
    if (input.action === "create_category") {
      const admin = await requireAdmin();
      const db = getDatabase();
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
    }

    const admin = await requireAdminCapability("stock:write");
    if (!await saveStock(getDatabase(), admin.id, input, admin.workspaceRole === "stock_keeper")) {
      return adminError("Stock changed or is no longer editable. Reload quantities before saving again.", 409);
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
