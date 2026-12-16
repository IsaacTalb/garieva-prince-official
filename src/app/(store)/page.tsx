import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import styles from "./home-page.module.css";
import { BrandSignoff } from "@/components/storefront/brand-signoff";
import { CoverCountdown } from "@/components/storefront/cover-countdown";
import { CoverMedia } from "@/components/storefront/cover-media";
import { HomeFloatingShowcase, HomeFloatingShowcaseLoading } from "@/components/storefront/home-floating-showcase";
import { getHomepageCover } from "@/lib/db/d1/homepage-cover";
import { listActiveHomepageContent } from "@/lib/db/d1/homepage_content";
import {
  HomepageAnnouncements,
  HomepageHeroes,
  HomepagePromotions,
} from "@/components/storefront/homepage-content";

export const dynamic = "force-dynamic";

function HomepageCover({ settings, readAt }: Awaited<ReturnType<typeof getHomepageCover>>) {
  if (settings.mode === "countdown") {
    return <CoverCountdown launchAt={settings.launchAt} initialTime={readAt} heading={settings.heading}
      mediaUrl={settings.mediaUrl} mediaType={settings.mediaType} />;
  }
  if (settings.mode === "live") {
    return (
      <section className={styles.editorialHero} aria-labelledby="home-title">
        <div className={styles.editorialCopy}>
          <h1 id="home-title">Garieva<br />Prince</h1>
          <Link className={styles.editorialAction} href="/collections">View collection <ArrowUpRight size={17} aria-hidden="true" /></Link>
        </div>
      </section>
    );
  }
  return (
    <section className={`collection-hero ${styles.mediaHero}`} aria-label="Garieva Prince latest collection">
      <h1 className="sr-only">Garieva Prince</h1>
      {settings.mode === "media" && <CoverMedia key={settings.mediaUrl} mediaUrl={settings.mediaUrl} posterUrl={settings.posterUrl} mediaType={settings.mediaType} />}
      <Link href="/collections" className="hero-collection-link">View collection <ArrowUpRight size={17} aria-hidden="true" /></Link>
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
    .map(({ id, headline, subheadline, media_type, media_url, cta_label, cta_href, theme, text_alignment, background_color, text_color }) => ({
      id, headline, subheadline, media_type, media_url, cta_label, cta_href, theme, text_alignment, background_color, text_color,
    }));
  const heroes = forSection("hero");
  const effectiveCover = cover.settings.mode === "countdown" &&
    Date.parse(cover.settings.launchAt) <= cover.readAt
    ? { ...cover, settings: cover.fallbackSettings }
    : cover;
  return (
    <>
      <HomepageAnnouncements blocks={forSection("announcement_bar")} />
      {/* Explicit Website Settings modes override only the hero; Live mode uses CMS heroes. */}
      {effectiveCover.settings.mode === "live" && heroes.length
        ? <HomepageHeroes blocks={heroes} />
        : <HomepageCover {...effectiveCover} />}
      <HomepagePromotions blocks={forSection("promo_banner")} />
      <div className="home-showcase">
        <Suspense fallback={<HomeFloatingShowcaseLoading />}><HomeFloatingShowcase /></Suspense>
        <BrandSignoff />
      </div>
    </>
  );
}
