"use client";

import { useState, useSyncExternalStore } from "react";

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribe(onChange: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
function motionPreference() {
  return window.matchMedia(motionQuery).matches;
}

export function CoverMedia({ mediaUrl, posterUrl }: { mediaUrl: string; posterUrl?: string }) {
  const reducedMotion = useSyncExternalStore(subscribe, motionPreference, () => true);
  const [playback, setPlayback] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const playing = playback ?? !reducedMotion;
  const gif = /\.gif$/i.test(new URL(mediaUrl).pathname);
  const still = failed || !playing;

  return (
    <>
      {still ? posterUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- Decorative, externally hosted still with known container size.
        <img className="cover-media" src={posterUrl} alt="" />
      ) : gif ? (
        // eslint-disable-next-line @next/next/no-img-element -- Preserve the original animated GIF from the media host.
        <img className="cover-media" src={mediaUrl} alt="" onError={() => setFailed(true)} />
      ) : (
        <video className="cover-media" src={mediaUrl} poster={posterUrl}
          muted autoPlay loop playsInline preload="metadata" aria-hidden="true"
          onError={() => setFailed(true)} />
      )}
      {!failed && (
        <button className="cover-motion-toggle" type="button" onClick={() => setPlayback(!playing)}>
          {playing ? "Pause motion" : "Play motion"}
        </button>
      )}
    </>
  );
}
