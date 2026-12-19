import Link from "next/link";
import { getPublishedCampaigns } from "@/lib/db/d1/published-campaigns";
import { getCampaignCovers } from "@/lib/db/d1/campaign-covers";
import { isValidCampaignMedia } from "@/schemas/campaign-cover";
import { CampaignCover } from "./campaign-cover";
import { DropCoverMedia } from "./drop-cover-media";
import dropStyles from "./drop-showcase.module.css";
import { EmptyState } from "@/components/shared/empty-state";

const utcDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export async function CampaignList({ kind }: { kind: "collections" | "drops" }) {
  const entries = await getPublishedCampaigns(kind);
  if (!entries.length) return kind === "collections"
    ? <EmptyState title="Collections are coming." description="The first chapter will appear here when it is ready." />
    : <EmptyState title="No drops announced." description="Release dates will be shared here once confirmed." />;

  const covers = await getCampaignCovers(kind, entries.map(({ id }) => id)).catch(() => null);
  if (kind === "drops") {
    return (
      <div className={dropStyles.list}>
        {entries.map((entry, index) => {
          const candidate = covers?.get(entry.id);
          const cover = candidate && isValidCampaignMedia(candidate.media_url, kind, entry.id, process.env.R2_PUBLIC_BASE_URL)
            ? candidate : null;
          return (
            <article className={dropStyles.card} key={entry.id}>
              <div className={dropStyles.stage} data-media={cover?.media_type ?? "none"}>
                {cover && <DropCoverMedia key={cover.media_url} cover={cover} priority={index === 0} />}
                <div className={dropStyles.copy}>
                  <span className={dropStyles.status}>{entry.opened ? "Live now" : "Coming soon"}</span>
                  <h2>{entry.name}</h2>
                  {entry.description && <p>{entry.description}</p>}
                  {entry.opensAt && Number.isFinite(Date.parse(entry.opensAt)) && (
                    <time dateTime={entry.opensAt}>{utcDate.format(new Date(entry.opensAt))} UTC</time>
                  )}
                </div>
              </div>
              {entry.products.length > 0 && <ul className={dropStyles.products}>{entry.products.map(({ slug, name }) => (
                <li key={slug}><Link href={`/products/${encodeURIComponent(slug)}`}>{name}</Link></li>
              ))}</ul>}
            </article>
          );
        })}
      </div>
    );
  }

  return (
    <div className="account-record-list">
      {entries.map((entry) => {
        const cover = covers?.get(entry.id);
        return (
        <article className="content-card" key={entry.id}>
          {cover && isValidCampaignMedia(cover.media_url, kind, entry.id, process.env.R2_PUBLIC_BASE_URL) && <CampaignCover cover={cover} />}
          <h2>{entry.name}</h2>
          {entry.description && <p>{entry.description}</p>}
          {entry.products.length > 0 && <ul>{entry.products.map(({ slug, name }) => (
            <li key={slug}><Link className="text-link" href={`/products/${encodeURIComponent(slug)}`}>{name}</Link></li>
          ))}</ul>}
        </article>
      ); })}
    </div>
  );
}
