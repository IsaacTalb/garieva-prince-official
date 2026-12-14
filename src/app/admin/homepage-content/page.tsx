import { PageIntro } from "@/components/shared/page-intro";
import { HomepageContentEditor } from "@/components/admin/homepage-content-editor";
import { requireAdminPage } from "@/lib/auth/session";
import { listHomepageContent } from "@/lib/db/d1/homepage_content";

export const metadata = { title: "Homepage Content" };

export default async function AdminHomepageContentPage() {
  await requireAdminPage();
  const content = await listHomepageContent().catch(() => null);

  return (
    <>
      <PageIntro eyebrow="Storefront" title="Homepage Content">
        <p>Manage the storefront’s hero slides, announcement bar and promo banners.</p>
      </PageIntro>
      <section className="page-content">
        {content === null
          ? <p className="content-card" role="status">Homepage content storage is unavailable. Check the CMS migration before editing.</p>
          : <HomepageContentEditor initialContent={content} />}
      </section>
    </>
  );
}
