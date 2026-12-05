import Link from "next/link";
import { notFound } from "next/navigation";
import { CatalogEditor } from "@/components/admin/catalog-editor";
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
  const admin = await requireAdminPage();

  const key = section as AdminSection;
  const { title, columns } = adminSections[key];
  const stockAction = key === "products" ? "product_stock" : key === "inventory" ? "variant_stock" : null;
  const db = getDatabase();
  const records = await getAdminSectionRecords(db, key);
  const campaign = key === "collections" || key === "drops" ? key : undefined;
  const options = campaign || key === "inventory"
    ? (await db`SELECT id, name FROM products ORDER BY name LIMIT 200`).map((row) => ({ id: String(row.id), name: String(row.name) }))
    : [];
  const canGrant = key === "admins" && Boolean(
    (await db`SELECT 1 FROM admins WHERE user_id = ${admin.id} AND role = 'super_admin'`)[0]
  );
  const createAction = campaign ? "campaign" : key === "products" ? "product" : key === "inventory" ? "variant"
    : canGrant ? "grant_role" : undefined;
  const editAction = campaign ? "campaign" : key === "products" ? "product" : key === "inventory" ? "variant" : key === "categories" ? "category"
    : canGrant ? "revoke_role" : undefined;
  return (
    <>
      <PageIntro eyebrow="Garieva Prince operations" title={title}>
        <p>{key === "transfers" ? "Review transfers and their recorded audit history." : "Review up to 100 records."}</p>
      </PageIntro>
      <section className="page-content">
        {createAction && records !== null && <CatalogEditor action={createAction} table={campaign} products={options} />}
        {key === "categories" && records !== null && <CatalogOperationForm action="create_category" />}
        {records === null ? <p>{title} storage has not been set up on this database.</p> :
          records.length === 0 ? <p>No records yet.</p> :
          <div className="admin-record-table">
            <table>
              <caption className="sr-only">{title}</caption>
              <thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}
                {key === "payments" && <th scope="col">Order</th>}
                {key === "transfers" && <th scope="col">History</th>}
                {stockAction && <th scope="col">Adjust stock</th>}
                {editAction && <th scope="col">Manage</th>}</tr></thead>
              <tbody>
                {records.map(({ id, ...record }) => (
                  <tr key={String(id)}>
                    {Object.entries(record).slice(0, columns.length).map(([field, value]) => (
                      <td key={field}>{value === null || value === "" ? "—" : String(value)}</td>
                    ))}
                    {stockAction && <td><CatalogOperationForm action={stockAction} id={String(id)} stock={Number(record.stock)} /></td>}
                    {editAction && <td>
                      {(editAction !== "revoke_role" || record.role !== "super_admin") &&
                        <CatalogEditor action={editAction} table={campaign} record={{ id, ...record }} />}
                      {key === "inventory" && Number(record.stock) === 0 && <CatalogEditor action="delete_variant" record={{ id }} />}
                      {campaign && <CatalogEditor action="assignment" table={campaign} record={{ id }} products={options} />}
                    </td>}
                    {key === "payments" && <td><Link className="text-link" href={`/admin/orders/${encodeURIComponent(String(id))}`}>Review payment</Link></td>}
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
