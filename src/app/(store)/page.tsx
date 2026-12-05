import { Suspense } from "react";
import Link from "next/link";
import { BrandSignoff } from "@/components/storefront/brand-signoff";
import { CoverCountdown } from "@/components/storefront/cover-countdown";
import { CoverMedia } from "@/components/storefront/cover-media";
import { PublishedProducts, ProductShowcaseLoading } from "@/components/storefront/product-showcase";
import { getHomepageCover } from "@/lib/db/d1/homepage-cover";

export const dynamic = "force-dynamic";

async function HomepageCover() {
  const { settings, readAt } = await getHomepageCover();
  return (
    <section className="collection-hero" aria-label="Garieva Prince latest collection">
      <h1 className="sr-only">Garieva Prince</h1>
      {settings.mode === "media" && <CoverMedia mediaUrl={settings.mediaUrl} posterUrl={settings.posterUrl} />}
      {settings.mode === "countdown"
        ? <CoverCountdown launchAt={settings.launchAt} initialTime={readAt} />
        : <Link href="/collections" className="hero-collection-link">{settings.mode === "live" ? "Live Now" : "View collection"}</Link>}
    </section>
  );
}

export default function HomePage() {
  return (
    <>
      <Suspense fallback={<div className="collection-hero" aria-hidden="true" />}>
        <HomepageCover />
      </Suspense>
      <section className="home-showcase" aria-label="All products">
        <Suspense fallback={<ProductShowcaseLoading />}><PublishedProducts /></Suspense>
        <BrandSignoff />
      </section>
    </>
  );
}
