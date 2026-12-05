import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/auth/session";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { getDatabase, isDatabaseConfigured } from "@/lib/db/d1/client";
import { CatalogOperationForm } from "@/components/admin/catalog-operation-form";
import { PageIntro } from "@/components/shared/page-intro";
import { adminSections, getAdminSectionRecords, type AdminSection } from "@/lib/admin/operations";

export default async function AdminSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!Object.hasOwn(adminSections, section)) notFound();
  if (!isCustomAuthConfigured() || !isDatabaseConfigured()) return null;
  await requireAdminPage();

  const key = section as AdminSection;
  const { title, columns } = adminSections[key];
  const stockAction = key === "products" ? "product_stock" : key === "inventory" ? "variant_stock" : null;
  const records = await getAdminSectionRecords(getDatabase(), key);
  return (
    <>
      <PageIntro eyebrow="Garieva Prince operations" title={title}>
        <p>{key === "transfers" ? "Review transfers and their recorded audit history." : "Review up to 100 records."}</p>
      </PageIntro>
      <section className="page-content">
        {key === "categories" && records !== null && <CatalogOperationForm action="create_category" />}
        {records === null ? <p>{title} storage has not been set up on this database.</p> :
          records.length === 0 ? <p>No records yet.</p> :
          <div className="admin-record-table">
            <table>
              <caption className="sr-only">{title}</caption>
              <thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}
                {key === "transfers" && <th scope="col">History</th>}
                {stockAction && <th scope="col">Adjust stock</th>}</tr></thead>
              <tbody>
                {records.map(({ id, ...record }) => (
                  <tr key={String(id)}>
                    {Object.entries(record).map(([field, value]) => (
                      <td key={field}>{value === null || value === "" ? "—" : String(value)}</td>
                    ))}
                    {stockAction && <td><CatalogOperationForm action={stockAction} id={String(id)} stock={Number(record.stock)} /></td>}
                    {key === "transfers" && <td><Link className="text-link" href={`/admin/transfers/${encodeURIComponent(String(id))}`}>View audit</Link></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}
      </section>
    </>
  );
}
