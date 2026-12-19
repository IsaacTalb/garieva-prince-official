"use client";

import { useState, useSyncExternalStore } from "react";
import type { CampaignCover } from "@/schemas/campaign-cover";
import styles from "./drop-showcase.module.css";

const motionQuery = "(prefers-reduced-motion: reduce)";

function subscribeToMotion(onChange: () => void) {
  const preference = window.matchMedia(motionQuery);
  preference.addEventListener("change", onChange);
  return () => preference.removeEventListener("change", onChange);
}

export function DropCoverMedia({ cover, priority }: { cover: CampaignCover; priority: boolean }) {
  const reducedMotion = useSyncExternalStore(
    subscribeToMotion,
    () => window.matchMedia(motionQuery).matches,
    () => true,
  );
  const [gifPlayback, setGifPlayback] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const gif = cover.media_type === "gif";
  const playing = gifPlayback ?? !reducedMotion;
  const position = { objectPosition: `${cover.focal_x}% ${cover.focal_y}%` };

  if (failed) return null;
  return (
    <div className={styles.media}>
      {cover.media_type === "video" ? (
        <video src={cover.media_url} aria-label={cover.alt_text || "Drop cover video"}
          controls muted playsInline preload={priority ? "metadata" : "none"}
          style={position} onError={() => setFailed(true)} />
      ) : (!gif || playing) && (
        // eslint-disable-next-line @next/next/no-img-element -- Published, already-sized campaign cover.
        <img src={cover.media_url} alt={cover.alt_text || ""} style={position}
          loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"}
          decoding="async" onError={() => setFailed(true)} />
      )}
      {gif && <button className={styles.motion} type="button" onClick={() => setGifPlayback(!playing)}>
        {playing ? "Pause cover animation" : "Play cover animation"}
      </button>}
    </div>
  );
}
