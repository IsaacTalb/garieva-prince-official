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
      return Response.json({ error: "No change made. Check that the record exists, is eligible, and has a unique slug or code." }, { status: 409 });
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
