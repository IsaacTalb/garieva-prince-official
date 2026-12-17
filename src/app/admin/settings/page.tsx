import { PageIntro } from "@/components/shared/page-intro";
import { requireAdminPage } from "@/lib/auth/session";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { isDatabaseConfigured } from "@/lib/db/d1/client";
import { getHomepageCover } from "@/lib/db/d1/homepage-cover";
import { ComingSoonForm } from "@/components/admin/coming-soon-form";
import { HomepageCoverForm } from "@/components/admin/homepage-cover-form";
import { CheckoutSetup } from "@/components/admin/checkout-setup";
import { CircleAlert } from "lucide-react";

export const metadata = { title: "Settings" };

export default async function AdminSettingsPage() {
  if (!isCustomAuthConfigured() || !isDatabaseConfigured()) return null;
  await requireAdminPage();

  const cover = await getHomepageCover().catch(() => ({
    fallbackSettings: { mode: "live" as const },
    comingSoon: { available: false, draft: null },
    available: false,
  }));

  return (
    <>
      <PageIntro eyebrow="Storefront" title="Website settings">
        <p>Control the homepage presentation and live collection experience.</p>
      </PageIntro>
      <section className="page-content admin-settings-layout">
        <CheckoutSetup />
        <div className="admin-settings-heading">
          <div>
            <p className="eyebrow">Homepage</p>
            <h2>Collection cover</h2>
          </div>
          <span className={cover.available ? "admin-settings-status is-live" : "admin-settings-status"}>
            {cover.available ? "Storage ready" : "Migration needed"}
          </span>
        </div>
        {!cover.available && (
          <div className="admin-schema-notice" role="status">
            <span className="admin-notice-icon"><CircleAlert size={19} /></span>
            <div>
              <strong>Homepage cover storage is not available</strong>
              <p>The homepage cover table may not exist in the active D1 database. Apply the required migration to enable publishing.</p>
            </div>
          </div>
        )}
        <HomepageCoverForm initialSettings={cover.fallbackSettings} available={cover.available} />
        <ComingSoonForm initial={cover.comingSoon.draft} available={cover.comingSoon.available} />
      </section>
    </>
  );
}
