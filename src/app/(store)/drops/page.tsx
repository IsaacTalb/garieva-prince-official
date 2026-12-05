import { PageIntro } from "@/components/shared/page-intro";
import { CampaignList } from "@/components/storefront/campaign-list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Drops" };
export default function DropsPage() {
  return <><PageIntro eyebrow="New releases" title="Worth waiting for."><p>The next Garieva Prince releases, in their own time.</p></PageIntro><section className="page-content"><CampaignList kind="drops" /></section></>;
}
