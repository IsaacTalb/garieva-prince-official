import Link from "next/link";
import { PageIntro } from "@/components/shared/page-intro";
import { StaffAccessForm } from "@/components/admin/staff-access-form";
import { requireAdminPageCapability } from "@/lib/auth/admin-capabilities";
import { getDatabase } from "@/lib/db/d1/client";

export const metadata = { title: "Staff access" };

export default async function StaffAccessPage() {
  await requireAdminPageCapability("staff:manage");
  const db = getDatabase();
  const [available] = await db`SELECT 1 FROM sqlite_master WHERE type='table' AND name='staff_access'`;
  const staff = available ? await db`SELECT u.email, s.role FROM staff_access s JOIN users u ON u.id=s.user_id ORDER BY u.email LIMIT 200` : [];
  return <>
    <PageIntro eyebrow="Owner settings" title="Staff access">
      <p>Give existing, verified accounts access to stock or fulfillment without letting them approve payments or change site settings.</p>
    </PageIntro>
    <section className="page-content">
      <div className="content-card">
        <h2>Need to give someone Admin access?</h2>
        <p>Use Admins to grant the Admin or Manager role to an existing, verified GP account. This works even when stock and fulfillment roles are unavailable.</p>
        <Link className="primary-link" href="/admin/admins">Open Admins</Link>
      </div>
      {available ? <>
        <div className="content-card"><h2>Assign a role</h2><StaffAccessForm /></div>
        <div className="account-record-list">{staff.map(row => <article className="content-card" key={String(row.email)}>
          <h2>{row.email}</h2><p>{row.role === "stock_keeper" ? "Stock keeper" : "Fulfillment staff"}</p>
          <StaffAccessForm email={String(row.email)} />
        </article>)}</div>
      </> : <div className="content-card" role="status">
        <h2>Stock and fulfillment roles are not set up</h2>
        <p>These two roles need the reviewed staff access database migration (0028). Admin and Manager access are managed separately.</p>
      </div>}
    </section>
  </>;
}
