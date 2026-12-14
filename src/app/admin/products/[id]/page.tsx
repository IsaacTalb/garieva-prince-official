import { MediaMetadataEditor } from "@/components/admin/media/media-metadata-editor";
import { ProductGalleryManager } from "@/components/admin/media/product-gallery-manager";
import { R2MediaLibrary } from "@/components/admin/media/r2-media-library";
import { notFound } from "next/navigation";
import { CatalogEditor } from "@/components/admin/catalog-editor";
import { requireAdminPage } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { PageIntro } from "@/components/shared/page-intro";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const db = getDatabase();
  const record = id === "new" ? undefined : (await db`SELECT * FROM products WHERE id = ${id}`)[0];
  if (id !== "new" && !record) notFound();
  const media = record ? await db`SELECT id, alt_text, position FROM product_media WHERE product_id=${id} ORDER BY COALESCE(position,0),id` : [];
  const colorways = record ? (await db`SELECT DISTINCT color_name FROM product_variants
    WHERE product_id=${id} AND color_name IS NOT NULL AND TRIM(color_name) <> '' ORDER BY color_name`
  ).map((row) => String(row.color_name)) : [];
  return (
    <>
      <PageIntro eyebrow="Catalog" title={record ? "Edit product" : "Create product"}>
        <p>Changes use the authorized catalog workflow.</p>
      </PageIntro>
      <section className="page-content admin-product-editor">
        <CatalogEditor action="product" record={record} open />
        {record && (
          <>
            <ProductGalleryManager productId={id} colorways={colorways} />
            <R2MediaLibrary productId={id} />
            <MediaMetadataEditor
              productId={id}
              rows={media.map((row) => ({
                id: Number(row.id),
                alt: String(row.alt_text ?? ""),
                position: Number(row.position ?? 0),
              }))}
            />
          </>
        )}
      </section>
    </>
  );
}

