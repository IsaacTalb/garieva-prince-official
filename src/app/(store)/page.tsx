import { Suspense } from "react";
import Link from "next/link";
import { BrandSignoff } from "@/components/storefront/brand-signoff";
import { PublishedProducts, ProductShowcaseLoading } from "@/components/storefront/product-showcase";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return <><section className="collection-hero" aria-label="Garieva Prince latest collection"><h1 className="sr-only">Garieva Prince</h1><Link href="/collections" className="hero-collection-link">LATEST COLLECTION</Link></section><section className="home-showcase" aria-label="All products"><Suspense fallback={<ProductShowcaseLoading />}><PublishedProducts /></Suspense><BrandSignoff /></section></>;
}
