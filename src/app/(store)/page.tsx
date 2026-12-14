import { Suspense } from "react";
import Link from "next/link";
import { BrandSignoff } from "@/components/storefront/brand-signoff";
import { CoverCountdown } from "@/components/storefront/cover-countdown";
import { CoverMedia } from "@/components/storefront/cover-media";
import { PublishedProducts, ProductShowcaseLoading } from "@/components/storefront/product-showcase";
import { getHomepageCover } from "@/lib/db/d1/homepage-cover";
import { listActiveHomepageContent } from "@/lib/db/d1/homepage_content";
import {
  HomepageAnnouncements,
  HomepageHeroes,
  HomepagePromotions,
} from "@/components/storefront/homepage-content";

export const dynamic = "force-dynamic";

function HomepageCover({ settings, readAt }: Awaited<ReturnType<typeof getHomepageCover>>) {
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

function isMissingHomepageContentTable(error: unknown): boolean {
  return error instanceof Error &&
    (/no such table: (?:main\.)?homepage_content\b/i.test(error.message) ||
      (error.cause !== error && isMissingHomepageContentTable(error.cause)));
}

export default async function HomePage() {
  const [active, cover] = await Promise.all([
    listActiveHomepageContent().catch((error: unknown) => {
      if (isMissingHomepageContentTable(error)) return [];
      throw error;
    }),
    getHomepageCover(),
  ]);
  const displayable = active.filter((block) => block.headline || block.subheadline ||
    (block.media_type && block.media_url) || (block.cta_label && block.cta_href));
  const forSection = (section: (typeof active)[number]["section"]) => displayable
    .filter((block) => block.section === section)
    .map(({ id, headline, subheadline, media_type, media_url, cta_label, cta_href, theme }) => ({
      id, headline, subheadline, media_type, media_url, cta_label, cta_href, theme,
    }));
  const heroes = forSection("hero");
  const effectiveCover = cover.settings.mode === "countdown" &&
    Date.parse(cover.settings.launchAt) <= cover.readAt
    ? { ...cover, settings: { mode: "live" as const } }
    : cover;
  return (
    <>
      <HomepageAnnouncements blocks={forSection("announcement_bar")} />
      {/* Explicit Website Settings modes override only the hero; Live mode uses CMS heroes. */}
      {effectiveCover.settings.mode === "live" && heroes.length
        ? <HomepageHeroes blocks={heroes} />
        : <HomepageCover {...effectiveCover} />}
      <HomepagePromotions blocks={forSection("promo_banner")} />
      <section className="home-showcase" aria-label="All products">
        <Suspense fallback={<ProductShowcaseLoading />}><PublishedProducts /></Suspense>
        <BrandSignoff />
      </section>
    </>
  );
}
