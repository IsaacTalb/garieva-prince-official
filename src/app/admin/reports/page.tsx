import { AdminSheetsSync } from "@/components/admin/admin-sheets-sync";
import { readSheetsStatus } from "@/lib/admin/sheets-status";
import { sheetsConfiguration } from "@/lib/admin/sheets-sync";
import { getDatabase } from "@/lib/db/d1/client";
import { PageIntro } from "@/components/shared/page-intro";
import { requireAdminPageCapability } from "@/lib/auth/admin-capabilities";

export const metadata = { title: "Sales reports" };

const myanmar = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Yangon", dateStyle: "medium", timeStyle: "short",
});

export default async function ReportsPage() {
  const admin = await requireAdminPageCapability("reports:read");
  const configuredSheet = admin.workspaceRole === "owner" ? sheetsConfiguration(process.env) : null;
  const db = getDatabase();
  const history = admin.workspaceRole === "owner" ? await readSheetsStatus(db, configuredSheet) : null;
  const [clock] = await db`SELECT date('now','+6 hours','+30 minutes') AS today`;
  const now = String(clock.today);
  return <>
    <PageIntro eyebrow="Garieva Prince operations" title="Sales reports">
      <p>Download a CSV for Excel or Google Sheets. The store remains the source of truth; editing a sheet never edits GP.</p>
    </PageIntro>
    <section className="page-content">
      <form className="content-card admin-catalog-filters" method="get" action="/api/admin/reports">
        <label>Report<select name="report"><option value="receipts">Daily bank-verified receipts</option><option value="tracking">Orders and tracking</option><option value="cod_cash">COD cash collections</option></select></label>
        <label>From (Myanmar time)<input name="from" type="date" required defaultValue={now.slice(0, 8) + "01"} /></label>
        <label>To (inclusive)<input name="to" type="date" required defaultValue={now} /></label>
        <button type="submit">Download CSV</button>
      </form>
      {admin.workspaceRole === "owner" && <AdminSheetsSync spreadsheetId={configuredSheet?.spreadsheetId ?? null} available={history !== null}>
        {!history ? <p>Refresh history unavailable. Check the GP database migration before syncing.</p> : <>
          {history.success ? <p><strong>Last successful refresh</strong> · {myanmar.format(history.success.at)} Myanmar time ({history.success.source})<br />
            {history.success.from} to {history.success.to} · {history.success.receiptDays} daily rows · {history.success.trackingOrders} orders
          </p> : <p>No successful refresh recorded for this destination.</p>}
          {history.warning && <p role="status">Last attempt · {myanmar.format(history.warning.at)} Myanmar time ({history.warning.source})<br />
            {history.warning.message}</p>}
        </>}
      </AdminSheetsSync>}
      <p>Receipts count money actually collected, including COD deposits, not the remaining balance. COD cash collections are a separate CSV, with separate merchandise and delivery columns. Exports omit addresses, bank references and screenshots.</p>
    </section>
  </>;
}
