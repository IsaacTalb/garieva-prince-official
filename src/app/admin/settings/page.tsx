import { requireAdminPage } from "@/lib/auth/session";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { getHomepageCover } from "@/lib/db/d1/homepage-cover";
import { isDatabaseConfigured } from "@/lib/db/d1/client";
import { HomepageCoverForm } from "@/components/admin/homepage-cover-form";
import { PageIntro } from "@/components/shared/page-intro";

export const metadata = { title: "Website settings" };

export default async function WebsiteSettingsPage() {
  if (!isCustomAuthConfigured() || !isDatabaseConfigured()) return null;
  await requireAdminPage();
  const { settings, available } = await getHomepageCover();

  return (
    <>
      <PageIntro eyebrow="Website settings" title="Homepage cover">
        <p>Choose what visitors see above the storefront catalog.</p>
      </PageIntro>
      <section className="page-content">
        {available
          ? <HomepageCoverForm initialSettings={settings} />
          : <p>Apply the homepage cover database migration to enable editing.</p>}
      </section>
    </>
  );
}
