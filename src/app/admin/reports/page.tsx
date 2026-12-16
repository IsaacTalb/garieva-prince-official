import { AdminSheetsSync } from "@/components/admin/admin-sheets-sync";
import { sheetsConfiguration } from "@/lib/admin/sheets-sync";
import { getDatabase } from "@/lib/db/d1/client";
import { PageIntro } from "@/components/shared/page-intro";
import { requireAdminPageCapability } from "@/lib/auth/admin-capabilities";

export const metadata = { title: "Sales reports" };

export default async function ReportsPage() {
  const admin = await requireAdminPageCapability("reports:read");
  const configuredSheet = admin.workspaceRole === "owner" ? sheetsConfiguration(process.env) : null;
  const db = getDatabase();
  const [clock] = await db`SELECT date('now','+6 hours','+30 minutes') AS today`;
  const now = String(clock.today);
  return <>
    <PageIntro eyebrow="Garieva Prince operations" title="Sales reports">
      <p>Download a CSV for Google Sheets. The store remains the source of truth; editing a sheet never edits GP.</p>
    </PageIntro>
    <section className="page-content">
      <form className="content-card admin-catalog-filters" method="get" action="/api/admin/reports">
        <label>Report<select name="report"><option value="receipts">Daily bank-verified receipts</option><option value="tracking">Orders and tracking</option></select></label>
        <label>From (Myanmar time)<input name="from" type="date" required defaultValue={now.slice(0, 8) + "01"} /></label>
        <label>To (inclusive)<input name="to" type="date" required defaultValue={now} /></label>
        <button type="submit">Download CSV</button>
      </form>
      {admin.workspaceRole === "owner" && <AdminSheetsSync spreadsheetId={configuredSheet?.spreadsheetId ?? null} />}
      <p>Receipts count money actually collected, including COD deposits, not the remaining balance. The exports omit account details, addresses, bank references and screenshots.</p>
    </section>
  </>;
}
