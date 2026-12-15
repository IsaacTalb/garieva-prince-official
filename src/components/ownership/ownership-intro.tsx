import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowUpRight, Check, ChevronRight, Nfc, Play, Plus } from "lucide-react";
import styles from "./ownership-intro.module.css";

type Preview = "passport" | "profile" | "transfer" | "email" | "tap" | "claim";

const features = [
  { title: "Verify & claim your piece", copy: "Check the verification result and add an eligible piece to your digital wardrobe.", preview: "passport" },
  { title: "Share your socials", copy: "Choose whether your owner profile and selected social links appear on a garment’s passport.", preview: "profile" },
  { title: "Transfer ownership", copy: "Pass the physical piece and its digital ownership to its next owner.", preview: "transfer" },
] satisfies { title: string; copy: string; preview: Preview }[];

const claimSteps = [
  { title: "Receive your code", copy: "For eligible purchases, your one-time Owner Code arrives by email after payment is approved.", preview: "email" },
  { title: "Tap your DNA Chip", copy: "When the garment arrives, hold an NFC-compatible phone near its tag and open the passport.", preview: "tap" },
  { title: "Sign in & claim", copy: "Open the claim link on the passport and enter your Owner Code to add the garment to your wardrobe.", preview: "claim" },
] satisfies { title: string; copy: string; preview: Preview }[];

const walkthrough = [
  { title: "Tap & verify", hint: "Open your garment’s passport.", copy: "Hold your phone near the tag. Open the notification and read the verification status on the passport. Opening the link alone does not prove authenticity." },
  { title: "Sign in & claim", hint: "Use your emailed Owner Code.", copy: "If the passport says the garment is eligible, follow its claim link, sign in, and enter your one-time code. Keep the code private." },
  { title: "Share your socials", hint: "Choose what appears on your profile.", copy: "In your account profile, choose whether your owner profile is public and which social links to show. You can change these settings later." },
  { title: "Transfer ownership", hint: "Pass ownership to the next owner.", copy: "From an eligible item in your wardrobe, start a transfer to the recipient’s email. They’ll need to sign in and accept before the transfer can be completed." },
];

function Jersey({ hero = false }: { hero?: boolean }) {
  return <Image src="/ownership/jersey.svg" alt={hero ? "Illustration of a dark navy jersey" : ""} width={300} height={270}
    className={styles.jersey} unoptimized loading={hero ? "eager" : "lazy"} />;
}

function ScreenPreview({ kind }: { kind: Preview }) {
  return (
    <div className={styles.preview} data-preview={kind} aria-hidden="true">
      {kind !== "email" && <div className={styles.wordmark}>GARIEVA PRINCE</div>}
      <div className={styles.previewBody}>
        {(kind === "passport" || kind === "tap" || kind === "transfer") && <Jersey />}
        {kind === "passport" && <>
          <span className={styles.verified}><Check size={13} /> Example: authenticity verified</span>
          <span className={styles.previewField}>Added to your wardrobe</span>
        </>}
        {kind === "profile" && <>
          <div className={styles.mockProfile}><span>GP</span><div><strong>Sample owner</strong><small>Public profile preview</small></div></div>
          {["Instagram", "TikTok", "Telegram"].map((social) => <span className={styles.previewField} key={social}>{social}<ArrowUpRight size={11} /></span>)}
        </>}
        {kind === "transfer" && <>
          <strong>Transfer Ownership</strong>
          <small>Recipient email</small>
          <span className={styles.previewField}>owner@example.com</span>
          <span className={styles.previewButton}>Continue</span>
        </>}
        {kind === "email" && <>
          <strong>Your Owner Code</strong>
          <small>Your piece is ready to claim.</small>
          <span className={`${styles.previewField} ${styles.code}`}>••••••••</span>
        </>}
        {kind === "tap" && <strong className={styles.tapLabel}><Nfc size={14} /> Tap to open your piece</strong>}
        {kind === "claim" && <>
          <strong>Claim Ownership</strong>
          <small>Enter your Owner Code</small>
          <span className={styles.previewField}>One-time code</span>
          <span className={styles.previewButton}>Claim Ownership</span>
        </>}
      </div>
    </div>
  );
}

function Questions() {
  return (
    <section className={styles.section} aria-labelledby="ownership-faq">
      <h2 id="ownership-faq">Frequently asked questions</h2>
      <div className={styles.faq}>
        <details><summary>Where is my DNA Chip?<Plus size={17} aria-hidden="true" /></summary>
          <p>The tag’s position can vary by garment. Check any instructions that came with your piece before trying to scan it.</p>
        </details>
        <details><summary>Where can I find my Owner Code?<Plus size={17} aria-hidden="true" /></summary>
          <p>Check the email tied to your eligible purchase after payment is approved, including your spam folder. The code is private and can be used only once.</p>
        </details>
        <details><summary>What if my phone does not read the chip?<Plus size={17} aria-hidden="true" /></summary>
          <p>Make sure your phone supports NFC and that it’s enabled if your phone has a setting for it. Unlock the phone, remove any thick case, and hold the NFC reader area close to the tag for a few seconds.</p>
        </details>
        <details><summary>How do I transfer ownership?<Plus size={17} aria-hidden="true" /></summary>
          <p>Open the item in <Link href="/account/wardrobe">your wardrobe</Link> and start a transfer if it’s eligible. The recipient needs to accept; you can follow its status under <Link href="/account/transfers">Ownership Transfers</Link>.</p>
        </details>
        <details><summary>Who can see my profile?<Plus size={17} aria-hidden="true" /></summary>
          <p>Manage public visibility and which social links appear in <Link href="/account/profile">your profile settings</Link>. The garment passport is separate from your account. Your Owner Code is never a public profile field.</p>
        </details>
      </div>
    </section>
  );
}

export function OwnershipIntro() {
  return (
    <div className={styles.ownership}>
      <section className={styles.hero} aria-labelledby="ownership-title">
        <div>
          <p className={styles.eyebrow}>Digital ownership</p>
          <h1 id="ownership-title">Your piece.<br className={styles.mobileBreak} /> Your ownership.</h1>
          <p>A DNA Chip inside an eligible Garieva Prince garment connects your physical piece to its digital identity.</p>
          <p>Check its authenticity status. Claim it in your wardrobe. Transfer ownership when it moves to someone new.</p>
          <a className={styles.cta} href="#ownership-walkthrough">See how it works <ArrowDown size={15} aria-hidden="true" /></a>
        </div>
        <figure className={styles.heroArt}><Jersey hero /><figcaption>Garment illustration</figcaption></figure>
      </section>

      <section className={styles.section} aria-labelledby="ownership-features">
        <h2 id="ownership-features">What you can do</h2>
        <div className={styles.cards}>
          {features.map(({ title, copy, preview }) => <article className={styles.card} key={preview}>
            <h3>{title}</h3><p>{copy}</p><ScreenPreview kind={preview} />
          </article>)}
        </div>
      </section>

      <section className={styles.section} id="ownership-walkthrough" aria-labelledby="walkthrough-title">
        <div className={styles.walkthrough}>
          <details className={styles.walkCard}>
            <summary>
              <span className={styles.stage}><Jersey /><span className={styles.play}><Play size={21} fill="currentColor" aria-hidden="true" /></span></span>
              <span className={styles.walkCaption}><strong id="walkthrough-title">Digital Ownership: A walkthrough</strong><ChevronRight size={16} aria-hidden="true" /></span>
            </summary>
            <ol className={styles.walkContent}>
              {walkthrough.map(({ title, copy }) => <li key={title}><strong>{title}</strong><p>{copy}</p></li>)}
            </ol>
          </details>
          <div className={styles.walkOutline}>
            <p className={styles.eyebrow}>What you’ll see</p>
            <ol>
              {walkthrough.map(({ title, hint }, i) => <li key={title}><span aria-hidden="true">0{i + 1}</span><div><strong>{title}</strong><p>{hint}</p></div></li>)}
            </ol>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="ownership-claim">
        <h2 id="ownership-claim">Claim your piece in 3 steps.</h2>
        <ol className={styles.cards}>
          {claimSteps.map(({ title, copy, preview }, i) => <li className={styles.card} key={preview}>
            <span className={styles.step} aria-hidden="true">0{i + 1}</span><h3>{title}</h3><p>{copy}</p><ScreenPreview kind={preview} />
          </li>)}
        </ol>
      </section>
      <Questions />
      <section className={styles.closing} aria-labelledby="ownership-wardrobe">
        <h2 id="ownership-wardrobe">Already own a piece?</h2>
        <Link className={styles.cta} href="/account/wardrobe">View My Wardrobe <ArrowUpRight size={15} aria-hidden="true" /></Link>
      </section>
    </div>
  );
}
