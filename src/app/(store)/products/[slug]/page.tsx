import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { RestockNotificationForm } from "@/components/storefront/restock-notification-form";
import { getPublishedProductDetailsBySlug } from "@/lib/db/d1/catalog";
import { getCurrentUser } from "@/lib/auth/session";
import { slugSchema } from "@/schemas/catalog";

export const dynamic = "force-dynamic";

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!slugSchema.safeParse(slug).success) notFound();
  const product = await getPublishedProductDetailsBySlug(slug);
  if (!product) notFound();
  return (
    <section className="page-content">
      <Link className="text-link" href="/products">← Back to shop</Link>
      <div className="product-detail" style={{ marginTop: 32 }}>
        <div>
          {product.image_url ? (
            <Image
              className="product-image"
              src={product.image_url}
              alt={product.image_alt ?? product.name}
              fetchPriority="high"
              loading="eager"
              width={640}
              height={640}
              unoptimized
            />
          ) : (
            <div className="product-image-missing">
              <ShoppingBag size={64} strokeWidth={1} />
              <span>Product photography is coming.</span>
            </div>
          )}
        </div>
        <div>
          <p className="eyebrow">Garieva Prince</p>
          <h1>{product.name}</h1>
          <p>{product.description}</p>
          <div className="content-card">
            <p>Purchasing is not available yet. The shop is preparing to open.</p>
            <button className="primary-link" disabled>Coming soon</button>
          </div>
          {product.variants.length === 0 && product.stock > 0 ? (
            <div className="content-card"><p>This option is currently available.</p></div>
          ) : (
            <Suspense fallback={<div className="content-card" role="status">Loading availability…</div>}>
              <ProductAvailability product={product} />
            </Suspense>
          )}
        </div>
      </div>
    </section>
  );
}

async function ProductAvailability({
  product,
}: {
  product: NonNullable<Awaited<ReturnType<typeof getPublishedProductDetailsBySlug>>>;
}) {
  const canSubscribe = product.variants.length === 0 ||
    product.variants.some((variant) => variant.stock <= 0);
  const user = canSubscribe ? await getCurrentUser() : null;
  return (
    <RestockNotificationForm
      productId={product.id}
      productStock={product.stock}
      variants={product.variants}
      signedIn={Boolean(user?.email)}
    />
  );
}
