import { PageIntro } from "@/components/shared/page-intro";
import { isPasswordStorageReady } from "@/lib/auth/password-accounts";
import { FoundationStatus } from "@/components/admin/foundation-status";
import { requireAdminPage } from "@/lib/auth/session";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { isDatabaseConfigured } from "@/lib/db/d1/client";

export const metadata = { title: "Operations" };
export default async function AdminPage() {
  // Recheck at the page boundary; layouts are not a substitute for authorization.
  if (!isCustomAuthConfigured() || !isDatabaseConfigured()) return null;
  await requireAdminPage();
  const passwordReady = await isPasswordStorageReady().catch(() => null);
  return <><PageIntro eyebrow="Garieva Prince operations" title="Dashboard"><p>A dedicated space for authorized administrators.</p></PageIntro><section className="page-content"><FoundationStatus />{passwordReady === false && <p role="status">Password sign-in and recovery are disabled. Apply D1 migration 0012 to the database bound to this Worker.</p>}</section></>;
}
