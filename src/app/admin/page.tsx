import { PageIntro } from "@/components/shared/page-intro";
import { FoundationStatus } from "@/components/admin/foundation-status";
import { requireAdminPage } from "@/lib/auth/session";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { isDatabaseConfigured } from "@/lib/db/d1/client";

export const metadata = { title: "Operations" };
export default async function AdminPage() {
  // Recheck at the page boundary; layouts are not a substitute for authorization.
  if (!isCustomAuthConfigured() || !isDatabaseConfigured()) return null;
  await requireAdminPage();
  return <><PageIntro eyebrow="Garieva Prince operations" title="Dashboard"><p>A dedicated space for authorized administrators.</p></PageIntro><section className="page-content"><FoundationStatus /></section></>;
}
