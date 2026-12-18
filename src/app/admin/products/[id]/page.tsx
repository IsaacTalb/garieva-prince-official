import Link from "next/link";
import { CatalogOperationForm } from "@/components/admin/catalog-operation-form";
import { ProductSizeChartEditor } from "@/components/admin/product-size-chart-editor";
import { getProductSizeChart } from "@/lib/db/d1/product_size_charts";
import { MediaMetadataEditor } from "@/components/admin/media/media-metadata-editor";
import { ProductGalleryManager } from "@/components/admin/media/product-gallery-manager";
import { notFound } from "next/navigation";
import { CatalogRemoveButton } from "@/components/admin/catalog-remove-button";
import { CatalogEditor } from "@/components/admin/catalog-editor";
import { requireAdminPage } from "@/lib/auth/session";
import { listRestorableProductDrafts } from "@/lib/admin/product-gallery-queries";
import { getDatabase } from "@/lib/db/d1/client";
import { ProductComposer } from "@/components/admin/product-composer";
import styles from "@/components/admin/product-composer.module.css";
import { PageIntro } from "@/components/shared/page-intro";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const db = getDatabase();
  const record = id === "new" ? undefined : (await db`SELECT * FROM products WHERE id = ${id} AND catalog_removed_at IS NULL`)[0];
  if (id !== "new" && !record) notFound();
  if (!record) return <>
    <PageIntro eyebrow="Products" title="Create product"><Link className="text-link" href="/admin/products">Back to products</Link></PageIntro>
    <section className="page-content admin-product-editor">
      <ProductComposer />
    </section>
  </>;
  const media = await db`SELECT id, alt_text, position FROM product_media WHERE product_id=${id} ORDER BY COALESCE(position,0),id`;
  const colorRows = await db`SELECT TRIM(color_name) AS name, MAX(is_active) AS active FROM product_variants
    WHERE product_id=${id} AND color_name IS NOT NULL AND TRIM(color_name) <> '' GROUP BY TRIM(color_name) ORDER BY name`;
  const colorways = colorRows.map(row => String(row.name));
  const activeColorways = colorRows.filter(row => Number(row.active) === 1).map(row => String(row.name));
  const variants = await db`SELECT id, product_id, size, color_name, color_hex, stock, price, is_active
    FROM product_variants WHERE product_id = ${id}
    ORDER BY color_name COLLATE NOCASE, size COLLATE NOCASE, id LIMIT 101`;
  const variantGroups = new Map<string, { label: string; rows: typeof variants }>();
  for (const variant of variants.slice(0, 100)) {
    const label = String(variant.color_name ?? "").trim();
    const key = label.toLowerCase();
    const group = variantGroups.get(key) ?? { label: label || "No color assigned", rows: [] };
    group.rows.push(variant);
    variantGroups.set(key, group);
  }
  const sizeChart = await getProductSizeChart(id);
  const options = [...variantGroups.values()].map(({ rows }) => ({
    name: String(rows[0].color_name ?? "").trim(),
    hex: String(rows.find(row => row.color_hex)?.color_hex ?? ""),
    sizes: rows.map(row => String(row.size || "Standard")),
  }));
  const active = Number(record.is_active) === 1;
  const sizes = ["XS", "S", "M", "L", "XL", "XXL", "3XL"];
  const rank = (size: unknown) => {
    const index = sizes.indexOf(String(size).toUpperCase());
    return index < 0 ? sizes.length : index;
  };
  const [[gallery], savedDrafts] = await Promise.all([
    db`SELECT count(*) AS total FROM product_images WHERE product_id=${id}`,
    listRestorableProductDrafts(db, id),
  ]);
  const restorable = savedDrafts.map(row => ({ id: String(row.id), createdAt: String(row.created_at) }));
  return (
    <>
      <PageIntro eyebrow="Products" title={String(record.name)}>
        <p>{active ? "Visible" : "Hidden"} · {Number(record.price).toLocaleString("en-US")} MMK
          {active && <> · <Link className="text-link" href={`/products/${encodeURIComponent(String(record.slug))}`}>View in shop</Link></>}</p>
        <Link href="#product-gallery" className="text-link">Manage photos &amp; video ({Number(gallery.total) + restorable.length})</Link>
      </PageIntro>
      <section className={`page-content admin-product-editor ${styles.editor}`}>
        <section className={styles.sizes} id="sizes" aria-label="Size and color availability">
          <h2>Colors &amp; sizes</h2>
          <details className={styles.add} open={variants.length === 0 || undefined}>
            <summary>Add colors or sizes</summary>
            <ProductComposer products={[{ id, name: String(record.name) }]} existing={options} productActive={active} />
          </details>
          {[...variantGroups].map(([key, { label, rows }], i) => (
            <section key={key}>
              <h3 className={styles.groupTitle}>
                <i aria-hidden="true" style={{ backgroundColor: options[i].hex || "#ececef" }} />
                {label}
              </h3>
              {rows.sort((a,b) => rank(a.size) - rank(b.size)).map(variant => (
                <details key={String(variant.id)}>
                  <summary className={styles.stockSummary}>
                    <strong>{String(variant.size || "Standard")}</strong>
                    <span>{Number(variant.price ?? record.price).toLocaleString("en-US")} MMK</span>
                    <span>{Number(variant.is_active) !== 1 ? "Hidden · " : ""}
                      {Number(variant.stock) === 0 ? "Sold out" : `${Number(variant.stock).toLocaleString("en-US")} in stock`} · Edit</span>
                  </summary>
                  <div className={styles.sizeActions}>
                    <CatalogOperationForm action="variant_stock" id={String(variant.id)} stock={Number(variant.stock)} />
                    <CatalogEditor action="variant" record={variant} />
                    {Number(variant.stock) === 0 && <CatalogEditor action="delete_variant" record={variant} />}
                  </div>
                </details>
              ))}
            </section>
          ))}
          {variants.length > 100 && <Link className="text-link" href={`/admin/inventory?q=${encodeURIComponent(String(record.name))}`}>More sizes in inventory →</Link>}
          {(variants.length === 0 || Number(record.stock) > 0) && <details>
            <summary>Product stock without sizes · {Number(record.stock)}</summary>
            <p className={styles.caption}>This quantity applies only when the product has no sizes.</p>
            <CatalogOperationForm action="product_stock" id={id} stock={Number(record.stock)} />
          </details>}
        </section>
        <details className={styles.disclosure}>
          <summary>Product details, base price &amp; visibility</summary>
          <CatalogEditor action="product" record={record} open />
        </details>
        <ProductGalleryManager key={String(gallery.total)} productId={id} colorways={colorways} activeColorways={activeColorways} productActive={active} restorable={restorable} />
        <details className={styles.disclosure}><summary>Size chart · measurements</summary>
          <ProductSizeChartEditor productId={id} chart={sizeChart} />
        </details>
        <details className={styles.disclosure}>
          <summary>Legacy product media tools</summary>
          <MediaMetadataEditor productId={id} rows={media.map(row => ({
            id: Number(row.id), alt: String(row.alt_text ?? ""), position: Number(row.position ?? 0),
          }))} />
        </details>
        <div><CatalogRemoveButton resource="products" id={id} afterHref="/admin/products" /></div>
      </section>
    </>
  );
}
