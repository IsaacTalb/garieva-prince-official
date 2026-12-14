import Link from "next/link";
import { PageIntro } from "@/components/shared/page-intro";
import styles from "@/components/shared/brand-story.module.css";

export const metadata = {
  title: "About us",
  description: "Meet Garieva Prince, an independent fashion label connecting personal style with the story of each piece.",
};

export default function AboutPage() {
  return (
    <>
      <PageIntro eyebrow="About Garieva Prince" title="Wear your own story.">
        <p>Independent fashion for people who make each piece their own.</p>
      </PageIntro>
      <section className={`page-content ${styles.story}`} aria-label="The Garieva Prince story">
        <article className="content-card">
          <p className="eyebrow">The label</p>
          <h2>Clothes are personal.</h2>
          <p>
            Garieva Prince is an independent fashion label. We start with the piece itself:
            how it looks, how it fits into your wardrobe, and what you make of it once it’s yours.
          </p>
          <p>
            Our collections are chapters, not rules for how to dress. Find something that feels
            like you and give it a story of its own.
          </p>
        </article>
        <article className="content-card">
          <p className="eyebrow">Beyond the garment</p>
          <h2>A story worth keeping.</h2>
          <p>
            We’re building a digital record for eligible garments so the details of an individual
            piece can stay with it. The record complements the garment; it doesn’t replace it.
          </p>
          <div className={styles.actions}>
            <Link className="primary-link" href="/collections">Explore collections</Link>
            <Link className="outline-button" href="/ownership">Learn about digital ownership</Link>
          </div>
        </article>
      </section>
    </>
  );
}
