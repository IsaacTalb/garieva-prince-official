import type { Metadata, Viewport } from "next";
import { requireAdminPageCapability } from "@/lib/auth/admin-capabilities";
import { workspaceHrefs } from "@/lib/auth/admin-policy";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { isDatabaseConfigured } from "@/lib/db/d1/client";
import { EmptyState } from "@/components/shared/empty-state";
import { AdminShell } from "@/components/admin/admin-shell";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  manifest: "/admin/manifest.webmanifest",
  icons: { apple: [{ url: "/admin-app/icon-180.png", sizes: "180x180" }] },
  appleWebApp: { capable: true, title: "GP Admin", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#ffffff", viewportFit: "cover" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!isCustomAuthConfigured() || !isDatabaseConfigured()) return <div className="page-content"><EmptyState title="Operations are unavailable." description="Administrator access is not available at this time." /></div>;
  const user = await requireAdminPageCapability();
  return <AdminShell allowedHrefs={workspaceHrefs(user.workspaceRole)} canManageStaff={user.workspaceRole === "owner"}>{children}</AdminShell>;
}
