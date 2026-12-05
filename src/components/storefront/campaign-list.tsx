import Link from "next/link";
import { getPublishedCampaigns } from "@/lib/db/d1/published-campaigns";
import { EmptyState } from "@/components/shared/empty-state";

const utcDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export async function CampaignList({ kind }: { kind: "collections" | "drops" }) {
  const entries = await getPublishedCampaigns(kind);
  if (!entries.length) return kind === "collections"
    ? <EmptyState title="Collections are coming." description="The first chapter will appear here when it is ready." />
    : <EmptyState title="No drops announced." description="Release dates will be shared here once confirmed." />;

  return (
    <div className="account-record-list">
      {entries.map((entry) => (
        <article className="content-card" key={entry.id}>
          {kind === "drops" && <p className="eyebrow">{entry.opened ? "Live now" : "Coming soon"}</p>}
          <h2>{entry.name}</h2>
          {entry.description && <p>{entry.description}</p>}
          {entry.opensAt && Number.isFinite(Date.parse(entry.opensAt)) && (
            <p><time dateTime={entry.opensAt}>{utcDate.format(new Date(entry.opensAt))} UTC</time></p>
          )}
          {entry.products.length > 0 && <ul>{entry.products.map(({ slug, name }) => (
            <li key={slug}><Link className="text-link" href={`/products/${encodeURIComponent(slug)}`}>{name}</Link></li>
          ))}</ul>}
        </article>
      ))}
    </div>
  );
}
