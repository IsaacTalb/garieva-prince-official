import { getProductSizeChart } from "@/lib/db/d1/product_size_charts";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductDetail } from "@/components/storefront/product-detail";
import { publicProductAssetUrl, publicProductGallery, type DetailMedia } from "@/components/storefront/product-detail-data";
import { getPublishedProductDetailsBySlug } from "@/lib/db/d1/catalog";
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

  const [assets, user, sizeChart] = await Promise.all([
    getProductImages(product.id).catch((error: unknown) => {
      if (!isMissingGalleryTable(error)) throw error;
      return [];
    }),
    canSubscribe ? getCurrentUser() : null,
    getProductSizeChart(product.id),
  ]);

  const publicBase = process.env.R2_PUBLIC_BASE_URL;
  const gallery = publicProductGallery(assets, publicBase);
  const fallbackUrl = publicProductAssetUrl(product.image_url, publicBase);
  const fallback: DetailMedia | null = fallbackUrl ? {
    id: "legacy-cover",
    url: fallbackUrl,
    thumbnail_url: null,
    alt_text: product.image_alt,
    media_type: "image",
    color_variant: null,
  } : null;

  return (
    <section className="page-content">
      <Link className="text-link" href="/products">← Back to shop</Link>
      <ProductDetail
        product={{ id: product.id, name: product.name, description: product.description,
          price: product.price, stock: product.stock, variants: product.variants }}
        gallery={gallery}
        fallback={fallback}
        signedIn={Boolean(user?.email)}
        sizeChart={sizeChart}
      />
    </section>
  );
}
