import styles from "@/components/admin/admin-workspace.module.css";
import { stockQueues, queueKey } from "@/lib/admin/workspace-queues";
import Link from "next/link";
import { CatalogOperationForm } from "@/components/admin/catalog-operation-form";
import { PageIntro } from "@/components/shared/page-intro";
import { requireAdminPageCapability } from "@/lib/auth/admin-capabilities";
import { getDatabase } from "@/lib/db/d1/client";

export const metadata = { title: "Stock room" };

export default async function StockRoom({ searchParams }: { searchParams: Promise<{ q?: string; queue?: string; before?: string }> }) {
  await requireAdminPageCapability("stock:write");
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const queue = queueKey(stockQueues, params.queue);
  const before = typeof params.before === "string" ? params.before.slice(0, 255) : "";
  const db = getDatabase();
  const rows = await db`
    WITH items AS (
      SELECT 'variant_stock' AS action, v.id AS id, p.name AS product, v.color_name AS color, v.size, v.stock
      FROM product_variants v JOIN products p ON p.id = v.product_id
      WHERE p.catalog_removed_at IS NULL AND v.is_active = 1
      UNION ALL
      SELECT 'product_stock' AS action, p.id AS id, p.name AS product, NULL AS color, NULL AS size, p.stock
      FROM products p WHERE p.catalog_removed_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id)
    )
    SELECT *, action || ':' || id AS cursor FROM items
    WHERE (${before} = '' OR action || ':' || id > ${before})
      AND CASE ${queue} WHEN 'low' THEN stock <= 2 WHEN 'empty' THEN stock = 0 ELSE 1 END
      AND instr(lower(product || ' ' || coalesce(color, '') || ' ' || coalesce(size, '')), lower(${query})) > 0
    ORDER BY cursor LIMIT 41
  `;
  return <>
    <PageIntro eyebrow="Staff workspace" title="Stock room"><p>Update quantities without changing prices or listings.</p></PageIntro>
    <section className="page-content">
      <nav className={`checkout-form ${styles.queueFilters}`} aria-label="Stock queues">
        {stockQueues.map(({ key, title }) => <Link key={key} className="outline-button"
          aria-current={queue === key ? "page" : undefined}
          href={`?${new URLSearchParams({ q: query, queue: key })}`}>{title}</Link>)}
      </nav>
      <form method="get" className="admin-catalog-filters">
        <input type="hidden" name="queue" value={queue} />
        <label>Find stock by product, color or size<input name="q" type="search" maxLength={100} defaultValue={query} /></label>
        <button type="submit">Search</button>
      </form>
      <div className={styles.queueList}>
        {rows.slice(0, 40).map((row) => <details key={String(row.cursor)}>
          <summary>
            <span><strong>{row.product}</strong><small>{[row.color, row.size].filter(Boolean).join(" · ") || "Standard"}</small></span>
            <span>{row.stock === 0 ? "Sold out" : `${row.stock} in stock`}<small>Adjust</small></span>
          </summary>
          <CatalogOperationForm action={row.action === "variant_stock" ? "variant_stock" : "product_stock"} id={String(row.id)} stock={Number(row.stock)} />
        </details>)}
        {!rows.length && <p>No matching stock records.</p>}
      </div>
      <nav aria-label="Stock room pages">
        {before && <Link className="text-link" href={`?${new URLSearchParams({ q: query, queue })}`}>First page</Link>}
        {rows.length > 40 && <Link className="text-link" href={`?${new URLSearchParams({ q: query, queue, before: String(rows[39].cursor) })}`}>Next page</Link>}
      </nav>
    </section>
  </>;
}
