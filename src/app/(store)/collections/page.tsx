import { PageIntro } from "@/components/shared/page-intro";
import { CampaignList } from "@/components/storefront/campaign-list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Collections" };
export default function CollectionsPage() {
  return <><PageIntro eyebrow="The house" title="A collection of intentions."><p>Distinct chapters in the Garieva Prince wardrobe.</p></PageIntro><section className="page-content"><CampaignList kind="collections" /></section></>;
}
