import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Shirt } from "lucide-react";
import type { ReactNode } from "react";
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

export async function HomeFloatingShowcase() {
  const products = (await getPublishedProducts("", { limit: HOME_PRODUCT_LIMIT })).slice(0, HOME_PRODUCT_LIMIT);

  return (
    <section className={styles.showcase} aria-labelledby="home-showcase-title">
      <header className={styles.header}>
        <h2 id="home-showcase-title" className={styles.visuallyHidden}>Featured products</h2>
        <Link href="/products" className={styles.viewAll}>
          Shop all <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </header>
      {products.length ? <FloatingProductGrid products={products} label="Selected pieces" />
        : <p className={styles.empty}>New Garieva Prince pieces will appear here.</p>}
    </section>
  );
}

type FloatingPiece = {
  id: string;
  name: string;
  slug: string;
  image_url: string | null;
  image_alt: string | null;
  href?: string;
  details?: ReactNode;
  actions?: ReactNode;
};

/** Shared visual and spacing for catalog, recommendations, and private wardrobe pieces. */
export function FloatingProductGrid({ products, label, wardrobe = false }: {
  products: FloatingPiece[]; label: string; wardrobe?: boolean;
}) {
  return (
    <ul className={`${styles.canvas}${wardrobe ? ` ${styles.wardrobeCanvas}` : ""}`} role="list" aria-label={label}>
      {products.map((product) => (
        <li key={product.id} className={styles.item}>
          <Link href={product.href ?? `/products/${encodeURIComponent(product.slug)}`} prefetch={false} className={styles.piece}>
            <span className={styles.visual}>
              {product.image_url ? (
                <Image
                  src={product.image_url}
                  alt={product.image_alt && product.image_alt !== product.name ? product.image_alt : ""}
                  width={384}
                  height={384}
                  unoptimized
                  className={styles.image}
                />
              ) : <Shirt size={42} strokeWidth={1} aria-hidden="true" />}
            </span>
            <span className={styles.caption}>{product.name}</span>
          </Link>
          {product.details}
          {product.actions}
        </li>
      ))}
    </ul>
  );
}
