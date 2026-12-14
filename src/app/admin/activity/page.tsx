import { Activity } from "lucide-react";
import { requireAdminPage } from "@/lib/auth/session";
import { listAdminActivityLog } from "@/lib/db/d1/activity_log";
import { PageIntro } from "@/components/shared/page-intro";

export const metadata = { title: "CMS activity" };

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
});

export default async function AdminActivityPage() {
  await requireAdminPage();
  const entries = await listAdminActivityLog();
  return (
    <>
      <PageIntro eyebrow="Administration" title="Activity">
        <p>Recent changes to the Garieva Prince back office. Times are shown in UTC.</p>
      </PageIntro>
      <section className="page-content" aria-label="Recent CMS activity">
        {entries.length ? (
          <ol className="cms-activity-list">
            {entries.map((entry) => {
              const timestamp = entry.created_at.includes("T")
                ? entry.created_at : entry.created_at.replace(" ", "T") + "Z";
              return (
                <li key={entry.id}>
                  <Activity size={18} aria-hidden="true" />
                  <p><strong>{entry.summary}</strong><br /><small>{entry.entity_type.replaceAll("_", " ")} · {entry.action}</small></p>
                  <time dateTime={timestamp}>{dateFormat.format(new Date(timestamp))}</time>
                </li>
              );
            })}
          </ol>
        ) : <p>No CMS activity has been recorded yet.</p>}
      </section>
    </>
  );
}
