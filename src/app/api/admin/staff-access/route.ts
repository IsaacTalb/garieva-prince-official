import { z } from "zod";
import { adminError, adminSuccess } from "@/lib/admin/api-response";
import { requireAdminCapability } from "@/lib/auth/admin-capabilities";
import { AccessError } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";

const inputSchema = z.strictObject({
  email: z.email().max(254),
  role: z.enum(["stock_keeper", "fulfillment", "revoke"]),
});

export async function POST(request: Request) {
  try {
    const actor = await requireAdminCapability("staff:manage");
    const parsed = inputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return adminError("Enter a verified account email and select a staff role.", 400);
    const db = getDatabase();
    const [storage] = await db`SELECT 1 FROM sqlite_master WHERE type='table' AND name='staff_access'`;
    if (!storage) return adminError("Staff roles are unavailable until the setup migration is applied.", 503);
    const { email, role } = parsed.data;
    const [target] = await db`SELECT id FROM users
      WHERE lower(email) = lower(${email}) AND email_verified_at IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM admins WHERE user_id=users.id)`;
    if (!target || target.id === actor.id) return adminError("Choose a verified account without an existing admin role.", 409);
    const id = String(target.id);
    const mutation = role === "revoke"
      ? { query: "DELETE FROM staff_access WHERE user_id=? AND NOT EXISTS(SELECT 1 FROM admins WHERE user_id=?)", params: [id, id] }
      : { query: `INSERT INTO staff_access(user_id, role, granted_by)
          SELECT id, ?, ? FROM users WHERE id=? AND email_verified_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM admins WHERE user_id=users.id)
          ON CONFLICT(user_id) DO UPDATE SET role=excluded.role, granted_by=excluded.granted_by, updated_at=datetime('now')`,
          params: [role, actor.id, id] };
    const [changes] = await db.batch([mutation, {
      query: `INSERT INTO admin_activity_log (id, admin_user_id, action, entity_type, entity_id, summary)
        SELECT ?, ?, ?, 'staff_access', ?, ? WHERE changes() = 1`,
      params: [crypto.randomUUID(), actor.id, role === "revoke" ? "deleted" : "updated", id,
        role === "revoke" ? "Revoked restricted staff access." : `Assigned restricted staff access: ${role}.`],
    }]);
    if (changes !== 1) return adminError("No matching staff access changed.", 409);
    return adminSuccess(role === "revoke" ? "Staff access revoked." : "Staff access saved.");
  } catch (error) {
    if (error instanceof AccessError) return adminError(error.message, error.status);
    console.error("Staff access change failed.");
    return adminError("Staff access could not be changed.", 503);
  }
}
