import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { PageIntro } from "@/components/shared/page-intro";

export const metadata = { title: "Transfer audit" };

export default async function TransferAuditPage({ params }: { params: Promise<{ transferId: string }> }) {
  await requireAdminPage();
  const { transferId } = await params;
  const db = getDatabase();
  const [transfer] = await db`
    SELECT item.serial_number, transfer.status FROM ownership_transfers transfer
    JOIN product_items item ON item.id = transfer.product_item_id WHERE transfer.id = ${transferId}
  `;
  if (!transfer) notFound();
  const events = await db`
    SELECT audit.action, audit.created_at, actor.email
    FROM audit_logs audit LEFT JOIN users actor ON actor.id = audit.actor_user_id
    WHERE audit.entity_type = 'ownership_transfer' AND audit.entity_id = ${transferId}
    ORDER BY audit.created_at DESC, audit.rowid DESC LIMIT 100
  `;
  return (
    <>
      <PageIntro eyebrow="Ownership transfers" title={`Transfer audit · ${String(transfer.serial_number)}`}>
        <p>Current status: {String(transfer.status).replaceAll("_", " ")}</p>
      </PageIntro>
      <section className="page-content">
        <Link className="text-link" href="/admin/transfers">Back to transfers</Link>
        {events.length ? <ol>{events.map((event, index) => (
          <li key={index}>{String(event.created_at)} · {String(event.action).replaceAll("_", " ")} · {String(event.email ?? "System")}</li>
        ))}</ol> : <p>No audit events recorded.</p>}
      </section>
    </>
  );
}
