"use client";

import { useState, useSyncExternalStore } from "react";
import { siteAssetStill, type SiteAssetType } from "@/schemas/site-media";

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribe(onChange: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
function motionPreference() {
  return window.matchMedia(motionQuery).matches;
}

export function CoverMedia({ mediaUrl, posterUrl, mediaType }: { mediaUrl: string; posterUrl?: string; mediaType?: SiteAssetType }) {
  const reducedMotion = useSyncExternalStore(subscribe, motionPreference, () => true);
  const [playback, setPlayback] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const playing = playback ?? !reducedMotion;
  const pathname = new URL(mediaUrl, "https://garievaprince.com").pathname;
  const gif = mediaType ? mediaType === "gif" : /\.gif$/i.test(pathname);
  const staticImage = mediaType ? mediaType === "image" : /\.(jpe?g|png|webp|avif)$/i.test(pathname);
  const still = failed || !playing;

  if (staticImage && !failed) return (
    // eslint-disable-next-line @next/next/no-img-element -- SSR for a public HTTPS cover photograph.
    <img className="cover-media" src={mediaUrl} alt="" fetchPriority="high" onError={() => setFailed(true)} />
  );

  return (
    <>
      {still ? (posterUrl || (gif && siteAssetStill(mediaUrl))) && (
        // eslint-disable-next-line @next/next/no-img-element -- Decorative, externally hosted still with known container size.
        <img className="cover-media" src={posterUrl ?? siteAssetStill(mediaUrl) ?? undefined} alt="" />
      ) : gif ? (
        // eslint-disable-next-line @next/next/no-img-element -- Preserve the original animated GIF from the media host.
        <img className="cover-media" src={mediaUrl} alt="" onError={() => setFailed(true)} />
      ) : (
        <video className="cover-media" src={mediaUrl} poster={posterUrl}
          muted autoPlay loop playsInline preload="metadata" aria-hidden="true"
          onError={() => setFailed(true)} />
      )}
      {!staticImage && !failed && (
        <button className="cover-motion-toggle" type="button" onClick={() => setPlayback(!playing)}>
          {playing ? "Pause motion" : "Play motion"}
        </button>
      )}
    </>
  );
}
