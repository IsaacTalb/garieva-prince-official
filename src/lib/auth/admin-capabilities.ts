import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { getDatabase } from "@/lib/db/d1/client";
import { AccessError, requireUser } from "./session";
import { permitsWorkspace, type AdminCapability, type WorkspaceRole } from "./admin-policy";

const getWorkspaceRole = cache(async (userId: string): Promise<WorkspaceRole | null> => {
  const db = getDatabase();
  const [admin] = await db`SELECT role FROM admins WHERE user_id = ${userId} LIMIT 1`;
  if (admin?.role === "super_admin") return "owner";
  if (admin?.role === "admin" || admin?.role === "manager") return admin.role;
  // Older databases keep existing admin behavior until the reviewed migration runs.
  const [table] = await db`SELECT 1 FROM sqlite_master WHERE type='table' AND name='staff_access'`;
  if (!table) return null;
  const [staff] = await db`SELECT role FROM staff_access WHERE user_id = ${userId} LIMIT 1`;
  return staff?.role === "stock_keeper" || staff?.role === "fulfillment" ? staff.role : null;
});

export async function hasAdminCapability(userId: string, capability: AdminCapability): Promise<boolean> {
  const role = await getWorkspaceRole(userId);
  return role !== null && permitsWorkspace(role, capability);
}

async function requireWorkspace(capability?: AdminCapability) {
  const user = await requireUser();
  const workspaceRole = await getWorkspaceRole(user.id);
  if (!workspaceRole || (capability && !permitsWorkspace(workspaceRole, capability))) throw new AccessError(403);
  return { ...user, workspaceRole };
}

export async function requireAdminCapability(capability: AdminCapability) {
  return requireWorkspace(capability);
}

export async function requireAdminPageCapability(capability?: AdminCapability) {
  try {
    return await requireWorkspace(capability);
  } catch (error) {
    if (error instanceof AccessError) {
      if (error.status === 401) redirect("/account/sign-in?next=admin");
      notFound();
    }
    throw error;
  }
}
