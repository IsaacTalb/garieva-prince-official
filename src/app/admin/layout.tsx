import { requireAdminPage } from "@/lib/auth/session";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { isDatabaseConfigured } from "@/lib/db/d1/client";
import { EmptyState } from "@/components/shared/empty-state";
import { AdminShell } from "@/components/admin/admin-shell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!isCustomAuthConfigured() || !isDatabaseConfigured()) return <div className="page-content"><EmptyState title="Operations are unavailable." description="Administrator access is not available at this time." /></div>;
  await requireAdminPage();
  return <AdminShell>{children}</AdminShell>;
}
