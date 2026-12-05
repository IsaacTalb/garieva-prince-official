import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { catalogAdminInput, saveCatalogOperation } from "@/lib/admin/catalog-management";

export async function POST(request: Request) {
  try {
    const actor = await requireAdmin();
    const parsed = catalogAdminInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Review the submitted fields." }, { status: 400 });
    const db = getDatabase();

    if (parsed.data.action === "grant_role" || parsed.data.action === "revoke_role") {
      const [operator] = await db`SELECT 1 FROM admins WHERE user_id = ${actor.id} AND role = 'super_admin'`;
      if (!operator) return Response.json({ error: "Super admin access is required." }, { status: 403 });
    }

    if (!(await saveCatalogOperation(db, actor.id, parsed.data))) {
      const error = (() => {
        switch (parsed.data.action) {
          case "campaign":
          case "product":
            return parsed.data.id
              ? "The record no longer exists or its slug is already in use."
              : "That slug is already in use.";
          case "assignment":
            return "No assignment changed. Check that the campaign and product exist and that the assignment is not already present.";
          case "variant":
            return "No change made. Check that the product and variant exist.";
          case "category":
            return "No change made. Check that the category exists and its slug is unique.";
          case "delete_variant":
            return "This variant has stock, history, or active references and cannot be deleted. Hide it instead.";
          case "grant_role":
            return "Choose a verified existing account that does not already have an admin role.";
          case "revoke_role":
            return "Only another admin or manager role can be revoked.";
        }
      })();
      return Response.json({ error }, { status: 409 });
    }
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof AccessError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof Error && /UNIQUE constraint failed/.test(error.message)) {
      return Response.json({ error: "That code or slug already exists." }, { status: 409 });
    }
    console.error("Catalog administration failed.");
    return Response.json({ error: "Could not save this change." }, { status: 500 });
  }
}
