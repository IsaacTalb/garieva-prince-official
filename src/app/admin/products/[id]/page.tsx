import Link from "next/link";
import { CatalogOperationForm } from "@/components/admin/catalog-operation-form";
import { ProductSizeChartEditor } from "@/components/admin/product-size-chart-editor";
import { getProductSizeChart } from "@/lib/db/d1/product_size_charts";
import { MediaMetadataEditor } from "@/components/admin/media/media-metadata-editor";
import { ProductGalleryManager } from "@/components/admin/media/product-gallery-manager";
import { R2MediaLibrary } from "@/components/admin/media/r2-media-library";
import { notFound } from "next/navigation";
import { CatalogRemoveButton } from "@/components/admin/catalog-remove-button";
import { CatalogEditor } from "@/components/admin/catalog-editor";
import { requireAdminPage } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { PageIntro } from "@/components/shared/page-intro";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const db = getDatabase();
  const record = id === "new" ? undefined : (await db`SELECT * FROM products WHERE id = ${id} AND catalog_removed_at IS NULL`)[0];
  if (id !== "new" && !record) notFound();
  const media = record ? await db`SELECT id, alt_text, position FROM product_media WHERE product_id=${id} ORDER BY COALESCE(position,0),id` : [];
  const colorways = record ? (await db`SELECT DISTINCT color_name FROM product_variants
    WHERE product_id=${id} AND is_active=1 AND color_name IS NOT NULL AND TRIM(color_name) <> '' ORDER BY color_name`
  ).map((row) => String(row.color_name)) : [];
  const variants = record ? await db`SELECT id, product_id, size, color_name, color_hex, stock, price, is_active
    FROM product_variants WHERE product_id = ${id}
    ORDER BY color_name COLLATE NOCASE, size COLLATE NOCASE, id LIMIT 101` : [];
  const variantGroups = new Map<string, { label: string; rows: typeof variants }>();
  for (const variant of variants.slice(0, 100)) {
    const label = String(variant.color_name ?? "").trim();
    const key = label.toLowerCase();
    const group = variantGroups.get(key) ?? { label: label || "No color assigned", rows: [] };
    group.rows.push(variant);
    variantGroups.set(key, group);
  }
  const sizeChart = record ? await getProductSizeChart(id) : null;
  return (
    <>
      <PageIntro eyebrow="Catalog" title={record ? "Edit product" : "Create product"}>
        <p>{record ? "Update product details, then manage its photos, videos and GIFs." : "Save the product first to enable photo, video and GIF uploads."}</p>
      </PageIntro>
      <section className="page-content admin-product-editor">
        <CatalogEditor action="product" record={record} open />
        {record && <div><CatalogRemoveButton resource="products" id={id} afterHref="/admin/products" /></div>}
        {record && (
          <>
            <ProductGalleryManager productId={id} colorways={colorways} productActive={Number(record.is_active) === 1} />
            <ProductSizeChartEditor productId={id} chart={sizeChart} />
            <section className="content-card" aria-label="Size and color availability">
              <h2>Size and color availability</h2>
              <p>Keep one product listing. Add a variant for each color and size, then assign its photos in the gallery above. Set the starting quantity and optional price when adding a size. For existing sizes, use Edit to change the price and the stock editor to update quantity.</p>
              <CatalogEditor action="variant" products={[{ id, name: String(record.name) }]} />
              {variants.length === 0 ? <p>No size or color variants have been added.</p> : [...variantGroups].map(([key, { label, rows }]) => (
                <section key={key}>
                  <h3>{label}</h3>
                  <ul style={{ paddingInlineStart: 20 }}>
                    {rows.map((variant) => (
                      <li key={String(variant.id)} style={{ marginBlock: 12 }}>
                        <strong>{String(variant.size ?? "Standard")}</strong>
                        <p>{Number(variant.stock) === 0 ? "Sold out" : `${Number(variant.stock).toLocaleString("en-US")} in stock`} · {Number(variant.is_active) === 1 ? "Visible in shop" : "Hidden"}</p>
                        <p>{Number(variant.price ?? record.price).toLocaleString("en-US")} MMK
                        {variant.price == null ? " (product price)" : " (variant price)"}</p>
                        <CatalogEditor action="variant" record={variant} />
                        {Number(variant.stock) === 0 && <CatalogEditor action="delete_variant" record={variant} />}
                        <CatalogOperationForm action="variant_stock" id={String(variant.id)} stock={Number(variant.stock)} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              {variants.length > 100 && <Link className="text-link" href={`/admin/inventory?q=${encodeURIComponent(String(record.name))}`}>More variants in inventory →</Link>}
            </section>
            <details>
              <summary>Legacy product media tools</summary>
              <R2MediaLibrary productId={id} />
              <MediaMetadataEditor
                productId={id}
                rows={media.map((row) => ({
                  id: Number(row.id),
                  alt: String(row.alt_text ?? ""),
                  position: Number(row.position ?? 0),
                }))}
              />
            </details>
          </>
        )}
      </section>
    </>
  );
}

