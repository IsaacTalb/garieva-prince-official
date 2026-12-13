import { notFound } from "next/navigation";
import { CatalogEditor } from "@/components/admin/catalog-editor";
import { CatalogRecordTable } from "@/components/admin/catalog-record-table";
import { requireAdminPage } from "@/lib/auth/session";
import { isCustomAuthConfigured } from "@/lib/auth/client";
import { getDatabase, isDatabaseConfigured } from "@/lib/db/d1/client";
import { CatalogOperationForm } from "@/components/admin/catalog-operation-form";
import { EmptyState } from "@/components/shared/empty-state";
import { PageIntro } from "@/components/shared/page-intro";
import { adminSections, recordSorts, getAdminRecordPage, type AdminSection } from "@/lib/admin/operations";

export default async function AdminSectionPage({ params, searchParams }: { params: Promise<{ section: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { section } = await params;
  if (!Object.hasOwn(adminSections, section)) notFound();
  if (!isCustomAuthConfigured() || !isDatabaseConfigured()) return null;
  const admin = await requireAdminPage();

  const key = section as AdminSection;
  const { title, columns } = adminSections[key];
  const stockAction = key === "products" ? "product_stock" : key === "inventory" ? "variant_stock" : null;
  const db = getDatabase();
  const result = await getAdminRecordPage(db, key, await searchParams ?? {});
  const { records, total, page, pageSize, query } = result;
  const pageUrl = (next: number) => `?${new URLSearchParams({ q: query.q, status: query.status, stock: query.stock, visibility: query.visibility, sort: query.sort, direction: query.direction, page: String(next) })}`;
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
        <p>{key === "transfers" ? "Review transfers and their recorded audit history." : "Search and sort all records with server-side pagination."}</p>
      </PageIntro>
      <section className="page-content">
        <form method="get" className="admin-catalog-filters">
          <label>Search all records<input type="search" name="q" maxLength={100} defaultValue={query.q} /></label>
          <label>Sort<select name="sort" defaultValue={query.sort}>{recordSorts[key].map(sort => <option key={sort} value={sort}>{sort === "name" ? "Primary field" : sort}</option>)}</select></label>
          <label>Direction<select name="direction" defaultValue={query.direction}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
          {["products", "inventory", "categories"].includes(key) && <label>Visibility<select name="visibility" defaultValue={query.visibility}><option value="all">All</option><option value="visible">Visible</option><option value="hidden">Hidden</option></select></label>}
          {["collections", "drops"].includes(key) && <label>Status<select name="status" defaultValue={query.status}>{["all", "draft", "published", "scheduled", "active", "closed", "archived"].map(status => <option key={status}>{status}</option>)}</select></label>}
          {["products", "inventory"].includes(key) && <label>Stock<select name="stock" defaultValue={query.stock}>{["all", "in-stock", "out-of-stock", "low-stock"].map(stock => <option key={stock}>{stock}</option>)}</select></label>}
          <button type="submit">Apply</button>
        </form>
        <nav aria-label="Record pages">
          {page > 1 && <a href={pageUrl(page - 1)}>Previous</a>}
          <span> Page {page} / {total} records </span>
          {page * pageSize < total && <a href={pageUrl(page + 1)}>Next</a>}
        </nav>
        {createAction && records !== null &&
          <div className="admin-catalog-primary-action">
            <CatalogEditor action={createAction} table={campaign} products={options} />
          </div>}
        {key === "categories" && records !== null &&
          <div className="admin-catalog-primary-action"><CatalogOperationForm action="create_category" /></div>}
        {records === null ? (
          <EmptyState
            title={`${title} storage is unavailable.`}
            description={
              campaign
                ? "The collection and drop tables are missing. Review migration 0016 against the production D1 migration ledger and schema before applying any migration."
                : key === "inventory"
                  ? "Variant visibility is unavailable. Review migration 0019 and confirm the D1 schema before applying any migration."
                  : "The required table is missing from this database. Review the D1 migration ledger and schema before applying migrations."
            }
          />
        ) : records.length === 0 ? (
          <EmptyState title={`No ${title.toLowerCase()} yet.`} description={createAction || key === "categories" ? "Use the action above to create the first record." : "Records will appear here when available."} />
        ) : (
          <CatalogRecordTable
            section={key}
            columns={columns}
            records={records}
            stockAction={stockAction}
            editAction={editAction}
            campaign={campaign}
            products={options}
          />
        )}
      </section>
    </>
  );
}
