export type WorkspaceRole = "owner" | "admin" | "manager" | "stock_keeper" | "fulfillment";
export type AdminCapability = "stock:write" | "fulfillment:manage" | "payment:review" | "staff:manage" | "reports:read" | "reports:sync" | "cod:settle";

export function permitsWorkspace(role: WorkspaceRole, capability: AdminCapability): boolean {
  if (role === "owner") return true;
  if (capability === "staff:manage" || capability === "reports:sync" || capability === "cod:settle") return false;
  if (role === "admin" || role === "manager") return true; // Preserve existing administrator access.
  return (role === "stock_keeper" && capability === "stock:write") ||
    (role === "fulfillment" && capability === "fulfillment:manage");
}

export function workspaceHrefs(role: WorkspaceRole): readonly string[] | undefined {
  if (role === "stock_keeper") return ["/admin", "/admin/stock-room"];
  if (role === "fulfillment") return ["/admin", "/admin/fulfillment"];
  return undefined;
}
