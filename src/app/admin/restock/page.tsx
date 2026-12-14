import Link from "next/link";
import { RestockCreateForm } from "@/components/admin/restock-create-form";
import { RestockCancelButton } from "@/components/admin/restock-cancel-button";
import { PageIntro } from "@/components/shared/page-intro";
import { listAdminRestockSubscriptions, listAdminRestockTargets } from "@/lib/admin/restock-admin";
import { requireAdminPage } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";

export const metadata = { title: "Restock subscriptions" };

export default async function RestockAdminPage({ searchParams }: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  await requireAdminPage();
  const rawPage = (await searchParams).page;
  const value = Number(typeof rawPage === "string" ? rawPage : 1);
  const page = Number.isSafeInteger(value) && value > 0 ? Math.min(value, 1000) : 1;
  const db = getDatabase();
  const [{ rows, hasMore }, { targets, truncated }] = await Promise.all([
    listAdminRestockSubscriptions(db, page), listAdminRestockTargets(db),
  ]);

  return <>
    <PageIntro eyebrow="Catalog" title="Restock subscriptions">
      <p>Review requests from the storefront and stop future alerts without deleting their history.</p>
    </PageIntro>
    <section className="page-content" aria-label="Restock subscriptions">
      <RestockCreateForm targets={targets} truncated={truncated} />
      {rows.length === 0 ? <p>No subscriptions on this page.</p> :
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead><tr><th scope="col">Product</th><th scope="col">Subscriber</th><th scope="col">Status</th><th scope="col">Created (UTC)</th><th scope="col">Actions</th></tr></thead>
            <tbody>{rows.map((row) => <tr key={row.id}>
              <td>{[row.product_name ?? "Product unavailable", row.variant_color, row.variant_size].filter(Boolean).join(" · ")}</td>
              <td>{row.email}</td>
              <td>{row.status}</td>
              <td><time dateTime={row.created_at.replace(" ", "T") + "Z"}>{row.created_at}</time></td>
              <td>{row.status === "active" && <RestockCancelButton id={row.id} />}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      <nav aria-label="Restock pagination" className="form-actions">
        {page > 1 && <Link href={`/admin/restock?page=${page - 1}`} className="outline-button">Previous</Link>}
        <span>Page {page}</span>
        {hasMore && page < 1000 && <Link href={`/admin/restock?page=${page + 1}`} className="outline-button">Next</Link>}
      </nav>
    </section>
  </>;
}
