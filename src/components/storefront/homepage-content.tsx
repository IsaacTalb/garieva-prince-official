"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties } from "react";
import type { HomepageContent } from "@/lib/db/d1/homepage_content";
import { siteAssetStill } from "@/schemas/site-media";
import styles from "./homepage-content.module.css";

type Block = Pick<HomepageContent, "id" | "headline" | "subheadline" | "media_type" | "media_url" | "cta_label" | "cta_href" | "theme" |
  "text_alignment" | "background_color" | "text_color">;
const motionQuery = "(prefers-reduced-motion: reduce)";
const rotateAfterMs = 6500;

function subscribeToMotion(callback: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function prefersReducedMotion() {
  return window.matchMedia(motionQuery).matches;
}

const assumeReducedMotion = () => true;
const hasMotion = (block: Block) => Boolean(block.media_url && (block.media_type === "video" || block.media_type === "gif"));

function blockStyle(block: Block) {
  const hex = /^#[0-9a-f]{6}$/i;
  const cover = block.background_color && hex.test(block.background_color) ? block.background_color : undefined;
  let text = block.text_color && hex.test(block.text_color) ? block.text_color : undefined;
  if (cover && !text) {
    const [red, green, blue] = [1, 3, 5].map((offset) => {
      const s = Number.parseInt(cover.slice(offset, offset + 2), 16) / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    text = 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? "#000000" : "#ffffff";
  }
  return {
    "--block-cover": cover,
    "--block-overlay": cover,
    "--block-text": text,
  } as CSSProperties;
}

function Media({ block, running, eager = false }: { block: Block; running: boolean; eager?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const player = video.current;
    if (!player) return;
    if (running) void player.play().catch(() => undefined);
    else player.pause();
  }, [running, block.media_url]);

  if (!block.media_url || !block.media_type) return null;
  const still = block.media_type === "gif" && !running ? siteAssetStill(block.media_url) : null;
  return (
    <div className={styles.mediaFrame} aria-hidden="true">
      {block.media_type === "video" ? (
        <video ref={video} className={styles.media} src={block.media_url} muted autoPlay={running} loop playsInline preload={running ? "metadata" : "none"} />
      ) : block.media_type === "image" || running || still ? (
        // eslint-disable-next-line @next/next/no-img-element -- CMS accepts external URLs and must preserve animated GIFs.
        <img className={styles.media} src={still ?? block.media_url} alt="" loading={eager ? "eager" : "lazy"} decoding="async" />
      ) : null}
    </div>
  );
}

function CallToAction({ block, className }: { block: Block; className?: string }) {
  return block.cta_href && block.cta_label
    ? <a href={block.cta_href} className={className}>{block.cta_label}</a>
    : null;
}

function Overlay({ block }: { block: Block }) {
  if (!(block.headline || block.subheadline || (block.cta_label && block.cta_href))) return null;
  return (
    <div className={styles.copy}>
      {block.headline && <h2>{block.headline}</h2>}
      {block.subheadline && <p>{block.subheadline}</p>}
      <CallToAction block={block} className={styles.cta} />
    </div>
  );
}

export function HomepageHeroes({ blocks }: { blocks: Block[] }) {
  const reducedMotion = useSyncExternalStore(subscribeToMotion, prefersReducedMotion, assumeReducedMotion);
  const [index, select] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const active = index % Math.max(1, blocks.length);
  const multiple = blocks.length > 1;
  const canAnimate = !reducedMotion && !paused;
  const animated = blocks.some(hasMotion);
  const rotating = multiple && canAnimate && !hovered && !focused;

  useEffect(() => {
    if (!rotating) return;
    const timer = window.setTimeout(() => select((active + 1) % blocks.length), rotateAfterMs);
    return () => window.clearTimeout(timer);
  }, [active, blocks.length, rotating]);

  function go(direction: number) {
    select((active + direction + blocks.length) % blocks.length);
  }

  return (
    <section className={`collection-hero ${styles.hero}`} aria-label="Garieva Prince homepage highlights"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}>
      <h1 className="sr-only">Garieva Prince</h1>
      {blocks.map((block, position) => (
        <article className={`${styles.slide} ${styles[block.theme]}`} data-visible={position === active}
          data-alignment={block.text_alignment} style={blockStyle(block)}
          aria-hidden={position !== active} inert={position !== active} key={block.id}>
          <Media block={block} running={canAnimate && position === active} eager={position === 0} />
          <Overlay block={block} />
        </article>
      ))}
      {(multiple || (animated && !reducedMotion)) && (
        <div className={styles.controls} aria-label="Homepage highlight controls">
          {multiple && <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous highlight">Previous</button>
            <span className={styles.position} aria-live={rotating ? "off" : "polite"}>{active + 1} / {blocks.length}</span>
            <button type="button" onClick={() => go(1)} aria-label="Next highlight">Next</button>
          </>}
          {!reducedMotion && (multiple || animated) && (
            <button type="button" onClick={() => setPaused((value) => !value)}>{paused ? "Play motion" : "Pause motion"}</button>
          )}
        </div>
      )}
    </section>
  );
}

function SecondaryBlock({ block, small }: { block: Block; small?: boolean }) {
  const reducedMotion = useSyncExternalStore(subscribeToMotion, prefersReducedMotion, assumeReducedMotion);
  const [paused, setPaused] = useState(false);
  return (
    <article className={`${small ? styles.announcement : styles.promo} ${styles[block.theme]}`}
      data-alignment={block.text_alignment} style={blockStyle(block)}>
      <Media block={block} running={!reducedMotion && !paused} />
      {small ? (
        <div className={styles.announcementCopy}>
          {block.headline && <strong>{block.headline}</strong>}
          {block.subheadline && <p>{block.subheadline}</p>}
          <CallToAction block={block} />
        </div>
      ) : <Overlay block={block} />}
      {hasMotion(block) && !reducedMotion && (
        <button className={styles.smallMotion} type="button" onClick={() => setPaused((value) => !value)}>
          {paused ? "Play" : "Pause"} {small ? "announcement" : "promotion"} motion
        </button>
      )}
    </article>
  );
}

export function HomepageAnnouncements({ blocks }: { blocks: Block[] }) {
  if (!blocks.length) return null;
  return (
    <aside className={styles.announcements} aria-label="Store announcements">
      {blocks.map((block) => <SecondaryBlock block={block} key={block.id} small />)}
    </aside>
  );
}

export function HomepagePromotions({ blocks }: { blocks: Block[] }) {
  if (!blocks.length) return null;
  return (
    <section className={styles.promos} aria-label="Store promotions">
      {blocks.map((block) => <SecondaryBlock block={block} key={block.id} />)}
    </section>
  );
}
