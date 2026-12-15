import Link from "next/link";
import { notFound } from "next/navigation";
import { CampaignCoverEditor } from "@/components/admin/campaign-cover-editor";
import { DropCoverEditor } from "@/components/admin/drop-cover-editor";
import { PageIntro } from "@/components/shared/page-intro";
import { requireAdminPage } from "@/lib/auth/session";
import { getCampaignCover } from "@/lib/db/d1/campaign-covers";
import { getDatabase } from "@/lib/db/d1/client";
import { listCampaignCoverLibrary } from "@/lib/r2/campaign-cover-library";
import { getR2Configuration } from "@/lib/r2/client";
import { campaignKindSchema } from "@/schemas/campaign-cover";

export const metadata = { title: "Campaign cover" };

export default async function CampaignCoverPage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  await requireAdminPage();
  const { kind, id } = await params;
  const parsed = campaignKindSchema.safeParse(kind);
  if (!parsed.success || !id || id.length > 128) notFound();
  const db = getDatabase();
  const [campaign] = parsed.data === "collections"
    ? await db`SELECT name FROM collections WHERE id = ${id} AND deleted_at IS NULL`
    : await db`SELECT name FROM drops WHERE id = ${id} AND deleted_at IS NULL`;
  if (!campaign) notFound();
  const [table] = await db`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'campaign_covers'`;
  const existing = table ? await getCampaignCover(parsed.data, id) : null;
  let publicMediaBase: string | undefined;
  try { publicMediaBase = getR2Configuration().R2_PUBLIC_BASE_URL; } catch { /* Unconfigured installations cannot save links. */ }

  const library = parsed.data === "collections" && table && publicMediaBase ? await listCampaignCoverLibrary().catch(() => []) : [];

  return (
    <>
      <PageIntro eyebrow="Campaign media" title={parsed.data === "drops" ? "Drop cover" : "Campaign cover"}><p>Adjust the cover without changing campaign publication or scheduling.</p></PageIntro>
      <section className="page-content">
        <p><Link className="text-link" href={`/admin/${parsed.data}`}>Back to {parsed.data}</Link></p>
        {table
          ? parsed.data === "drops"
            ? <DropCoverEditor key={id} id={id} name={String(campaign.name)} existing={existing} publicMediaBase={publicMediaBase} />
            : <CampaignCoverEditor key={id} id={id} name={String(campaign.name)} existing={existing} publicMediaBase={publicMediaBase} library={library} />
          : <p role="status">Cover storage is not available. The campaign cover migration is required.</p>}
      </section>
    </>
  );
}
