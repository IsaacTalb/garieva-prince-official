import { getProductSizeChart } from "@/lib/db/d1/product_size_charts";
import Link from "next/link";
import { X } from "lucide-react";
import styles from "@/components/storefront/product-detail.module.css";
import { notFound } from "next/navigation";
import { ProductDetail } from "@/components/storefront/product-detail";
import { combinedProductGallery, relatedProductPhotos } from "@/components/storefront/product-detail-data";
import { getPublishedProductDetailsBySlug, getPublishedProducts } from "@/lib/db/d1/catalog";
import { getMediaByProduct } from "@/lib/db/d1/product_media";
import { getProductImages } from "@/lib/db/d1/product_images";
import { getCurrentUser } from "@/lib/auth/session";
import { slugSchema } from "@/schemas/catalog";

export const dynamic = "force-dynamic";

function isMissingGalleryTable(error: unknown): boolean {
  for (let cause: unknown = error; cause instanceof Error; cause = cause.cause) {
    if (/no such table:\s*(?:main\.)?product_images\b/i.test(cause.message)) return true;
  }
  return false;
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!slugSchema.safeParse(slug).success) notFound();
  const product = await getPublishedProductDetailsBySlug(slug);
  if (!product) notFound();
  const canSubscribe = product.variants.length
    ? product.variants.some((variant) => variant.stock <= 0)
    : product.stock <= 0;

  const [assets, legacyAssets, user, sizeChart, otherPieces] = await Promise.all([
    getProductImages(product.id).catch((error: unknown) => {
      if (!isMissingGalleryTable(error)) throw error;
      return [];
    }),
    getMediaByProduct(product.id),
    canSubscribe ? getCurrentUser() : null,
    getProductSizeChart(product.id),
    getPublishedProducts("", { limit: 20 }).catch(() => []),
  ]);

  const gallery = combinedProductGallery(assets, legacyAssets.map(({ object_key, alt_text }) =>
    ({ object_key, alt_text: alt_text ?? null })), process.env.R2_PUBLIC_BASE_URL, product.id);

  return (
    <section className={styles.productViewer}>
      <nav className={styles.viewerNav} aria-label="Product navigation">
        <Link className={styles.viewerWordmark} href="/" aria-label="Garieva Prince home">Garieva Prince</Link>
        <Link className={styles.iconControl} href="/products" aria-label="Exit product, back to shop">
          <X size={20} aria-hidden="true" />
        </Link>
      </nav>
      <ProductDetail
        product={{ id: product.id, name: product.name, description: product.description,
          price: product.price, stock: product.stock, variants: product.variants }}
        gallery={gallery}
        fallback={null}
        signedIn={Boolean(user?.email)}
        sizeChart={sizeChart}
        related={relatedProductPhotos(otherPieces, product.id)}
      />
    </section>
  );
}
