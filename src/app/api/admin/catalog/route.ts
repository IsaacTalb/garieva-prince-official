import { adminError, adminMutation } from "@/lib/admin/api-response";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { catalogAdminInput, saveCatalogOperation } from "@/lib/admin/catalog-management";

export async function POST(request: Request) {
  try {
    const actor = await requireAdmin();
    const parsed = catalogAdminInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return adminError("Review the submitted fields.", 400);
    const db = getDatabase();

    if (parsed.data.action === "grant_role" || parsed.data.action === "revoke_role") {
      const [operator] = await db`SELECT 1 FROM admins WHERE user_id = ${actor.id} AND role = 'super_admin'`;
      if (!operator) return adminError("Super admin access is required.", 403);
    }

    const input = parsed.data;
    const newId = crypto.randomUUID();
    const recordId = "id" in input && input.id ? input.id : newId;
    if (!(await saveCatalogOperation(db, actor.id, input, newId))) {
      const error = (() => {
        switch (parsed.data.action) {
          case "campaign":
          case "product":
            return parsed.data.id
              ? "The record no longer exists."
              : "Could not allocate a URL handle for this record.";
          case "assignment":
            return "No assignment changed. Check that the campaign and product exist and that the assignment is not already present.";
          case "add_sizes":
            return "No sizes added. Check the product and remove sizes that already exist for this color, including hidden sizes.";
          case "variant":
            return "Could not save this variant. Check that the product exists and this color and size combination is not already listed.";
          case "category":
            return "No change made. Check that the category exists.";
          case "delete_variant":
            return "This variant has stock, history, or active references and cannot be deleted. Hide it instead.";
          case "grant_role":
            return "Choose a verified existing account that does not already have an admin role.";
          case "revoke_role":
            return "Only another admin or manager role can be revoked.";
        }
      })();
      return adminError(error, 409);
    }
    if (input.action === "add_sizes") {
      const count = input.groups.reduce((total, group) => total + group.sizes.length, 0);
      const message = `${count} ${count === 1 ? "size" : "sizes"} added.`;
      return adminMutation({
        admin_user_id: actor.id, action: "created", entity_type: "variant", entity_id: input.productId,
        summary: `${message} ${input.groups.map(group => group.color || "Standard").join(", ")}`.slice(0, 500),
      }, message, { id: input.productId });
    }
    const action = input.action === "delete_variant" || input.action === "revoke_role" ||
      (input.action === "assignment" && input.remove) ? "deleted" :
      input.action === "grant_role" || input.action === "assignment" ||
      (["campaign", "product", "variant"].includes(input.action) && !("id" in input && input.id))
        ? "created" : "updated";
    const entity = input.action === "campaign" ? (input.table === "drops" ? "drop" : "collection") :
      input.action === "revoke_role" || input.action === "grant_role" ? "admin_role" :
      input.action === "delete_variant" ? "variant" : input.action;
    const entityId = input.action === "assignment" ? `${recordId}:${input.productId}` : recordId;
    const label = entity.replaceAll("_", " ");
    const message = `${label.charAt(0).toUpperCase()}${label.slice(1)} ${action}.`;
    return adminMutation({
      admin_user_id: actor.id, action, entity_type: entity, entity_id: entityId,
      summary: message,
    }, message, { id: recordId });
  } catch (error) {
    if (error instanceof AccessError) return adminError(error.message, error.status);
    if (error instanceof Error && /UNIQUE constraint failed/.test(error.message)) {
      return adminError("That code or slug already exists.", 409);
    }
    console.error("Catalog administration failed.");
    return adminError("Could not save this change.", 500);
  }
}
