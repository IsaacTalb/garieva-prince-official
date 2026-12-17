import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Shirt } from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { getPublishedProducts } from "@/lib/db/d1/catalog";
import styles from "./home-floating-showcase.module.css";

const HOME_PRODUCT_LIMIT = 12;

export function HomeFloatingShowcaseLoading() {
  return (
    <div className={styles.loading} role="status">
      Preparing the latest pieces…
    </div>
  );
}

async function FeaturedPieces({ aboveFold }: { aboveFold: boolean }) {
  const products = (await getPublishedProducts("", { limit: HOME_PRODUCT_LIMIT })).slice(0, HOME_PRODUCT_LIMIT);

  return products.length ? <FloatingProductGrid products={products} label="Selected pieces" eagerFirst={aboveFold} />
    : <p className={styles.empty}>New Garieva Prince pieces will appear here.</p>;
}

export function HomeFloatingShowcase({ showCollection }: { showCollection: boolean }) {
  return (
    <section className={styles.showcase} data-compact={showCollection} aria-labelledby="home-showcase-title">
      <h2 id="home-showcase-title" className={styles.visuallyHidden}>Featured products</h2>
      <Suspense fallback={<HomeFloatingShowcaseLoading />}><FeaturedPieces aboveFold={showCollection} /></Suspense>
      <nav className={styles.header} aria-label="Browse more">
        {showCollection && (
          <Link href="/collections" className={styles.viewAll}>
            View collection <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        )}
        <Link href="/products" className={styles.viewAll}>
          Shop all <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </nav>
    </section>
  );
}

type FloatingPiece = {
  id: string;
  name: string;
  slug: string;
  image_url: string | null;
  image_alt: string | null;
  priceLabel?: string;
  href?: string;
  details?: ReactNode;
  actions?: ReactNode;
};

/** Shared visual and spacing for catalog, recommendations, and private wardrobe pieces. */
export function FloatingProductGrid({ products, label, wardrobe = false, eagerFirst = false }: {
  products: FloatingPiece[]; label: string; wardrobe?: boolean; eagerFirst?: boolean;
}) {
  return (
    <ul className={`${styles.canvas}${wardrobe ? ` ${styles.wardrobeCanvas}` : ""}`} role="list" aria-label={label}>
      {products.map((product, index) => (
        <li key={product.id} className={styles.item}>
          <Link href={product.href ?? `/products/${encodeURIComponent(product.slug)}`} prefetch={false} className={styles.piece}>
            <span className={styles.visual}>
              {product.image_url ? (
                <Image
                  src={product.image_url}
                  alt={product.image_alt && product.image_alt !== product.name ? product.image_alt : ""}
                  width={384}
                  height={384}
                  loading={eagerFirst && index < 3 ? "eager" : "lazy"}
                  unoptimized
                  className={styles.image}
                />
              ) : <Shirt size={42} strokeWidth={1} aria-hidden="true" />}
            </span>
            <span className={styles.caption}>{product.name}</span>
            {!wardrobe && product.priceLabel && <span className={styles.price}>{product.priceLabel}</span>}
          </Link>
          {product.details}
          {product.actions}
        </li>
      ))}
    </ul>
  );
}
