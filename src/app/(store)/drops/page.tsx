import { CampaignList } from "@/components/storefront/campaign-list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Drops" };
export default function DropsPage() {
  return <section className="page-content"><h1 className="sr-only">New drops</h1><CampaignList kind="drops" /></section>;
}
