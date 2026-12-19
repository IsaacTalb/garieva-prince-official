import { getDatabase } from "@/lib/db/d1/client";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicProfile } from "@/lib/db/d1/public-profiles";
import styles from "./profile.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Member profile",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PublicMemberPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const profile = await getPublicProfile(username, getDatabase());
  if (!profile) notFound();
  return (
    <section className={styles.canvas} aria-labelledby="member-name">
      <article className={styles.card}>
        <p className={styles.eyebrow}>Garieva Prince / Member</p>
        <span aria-hidden="true" className={styles.avatar}>{Array.from(profile.name)[0]?.toUpperCase()}</span>
        <h1 id="member-name">{profile.name}</h1>
        <p className={styles.handle}>@{profile.username}</p>
        {profile.bio && <p className={styles.bio}>{profile.bio}</p>}
        {profile.socials.length > 0 && <ul className={styles.socials} aria-label="Social profiles">
          {profile.socials.map(({ name, url }) => <li key={name}><a href={url} rel="nofollow noreferrer">{name === "tiktok" ? "TikTok" : name}</a></li>)}
        </ul>}
        <Link href="/products" className={styles.shop}>Explore the shop <span aria-hidden="true">↗</span></Link>
      </article>
    </section>
  );
}
