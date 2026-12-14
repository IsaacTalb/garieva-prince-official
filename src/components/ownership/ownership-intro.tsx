import Link from "next/link";
import styles from "@/components/shared/brand-story.module.css";

export function OwnershipIntro() {
  return (
    <section className={`page-content ${styles.story}`} aria-label="How digital ownership works">
      <article className="content-card">
        <p className="eyebrow">01 / Passport</p>
        <h2>Identify the piece.</h2>
        <p>
          A registered piece has its own garment passport. It can show details such as the model,
          drop, colour, size, and serial number. An NFC tag can open that record on a compatible phone.
        </p>
      </article>
      <article className="content-card">
        <p className="eyebrow">02 / Claim</p>
        <h2>Link it to your wardrobe.</h2>
        <p>
          When a piece is eligible and you receive a one-time ownership code, follow the claim
          link on its passport and sign in. Keep your code private.
        </p>
      </article>
      <article className="content-card">
        <p className="eyebrow">03 / Privacy</p>
        <h2>Decide what you share.</h2>
        <p>
          A garment passport is separate from your account. Your privacy settings control
          whether your owner profile is shown publicly.
        </p>
        <div className={styles.actions}>
          <Link className="outline-button" href="/account/wardrobe">Open your wardrobe</Link>
        </div>
      </article>
      <aside className={`content-card ${styles.clarification}`} aria-labelledby="passport-verification">
        <h2 id="passport-verification">A passport is not proof of authenticity.</h2>
        <p>
          Opening a link or scanning a tag does not, on its own, verify authenticity or prove
          who owns a garment. Check the verification status shown on the passport.
          Claiming depends on the individual piece’s eligibility.
        </p>
      </aside>
    </section>
  );
}
