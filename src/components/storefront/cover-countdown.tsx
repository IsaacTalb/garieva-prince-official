"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "./cover-countdown.module.css";

export function CoverCountdown({ launchAt, initialTime, heading = "Coming Soon", mediaUrl, mediaType }: {
  launchAt: string; initialTime: number; heading?: string; mediaUrl?: string; mediaType?: "image" | "gif" | "video";
}) {
  const router = useRouter();
  const [now, setNow] = useState(initialTime);
  const deadline = Date.parse(launchAt);
  const refreshedDeadline = useRef<number | null>(null);
  const [motionPaused, setMotionPaused] = useState(false);
  const backgroundVideo = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = backgroundVideo.current;
    if (!video) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const synchronize = () => {
      if (reduced.matches || motionPaused) video.pause();
      else void video.play().catch(() => undefined);
    };
    synchronize();
    reduced.addEventListener("change", synchronize);
    return () => { reduced.removeEventListener("change", synchronize); video.pause(); };
  }, [mediaType, mediaUrl, motionPaused]);

  useEffect(() => {
    function tick() {
      const current = Date.now();
      setNow(current);
      if (current >= deadline) {
        window.clearInterval(timer);
        if (refreshedDeadline.current !== deadline) {
          refreshedDeadline.current = deadline;
          router.refresh();
        }
      }
    }
    const timer = window.setInterval(tick, 1000);
    tick();
    return () => window.clearInterval(timer);
  }, [deadline, router]);

  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));
  if (!remaining) return <Link href="/collections" className="hero-collection-link">Live Now</Link>;

  const units = [
    ["Days", Math.floor(remaining / 86400)],
    ["Hours", Math.floor(remaining / 3600) % 24],
    ["Minutes", Math.floor(remaining / 60) % 60],
    ["Seconds", remaining % 60],
  ] as const;

  return (
    <section className={styles.cover} aria-labelledby="countdown-heading">
      {mediaUrl && (mediaType === "video"
        ? <video ref={backgroundVideo} className={styles.media} src={mediaUrl} muted loop playsInline preload="metadata" aria-hidden="true" />
        : <picture>
          {mediaType === "gif" && <source media="(prefers-reduced-motion: reduce)" srcSet={`${mediaUrl}?still=1`} />}
          <img className={styles.media} src={motionPaused && mediaType === "gif" ? `${mediaUrl}?still=1` : mediaUrl} alt="" aria-hidden="true" />
        </picture>)}
      {mediaUrl && (mediaType === "gif" || mediaType === "video") && (
        <button className={styles.pause} type="button" onClick={() => setMotionPaused((paused) => !paused)}>
          {motionPaused ? "Play cover" : "Pause cover"}
        </button>
      )}
      <div className={styles.content}>
        <h1 id="countdown-heading">{heading}</h1>
        <dl aria-label="Time until collection launch" className={styles.units}>
          {units.map(([label, value]) => (
            <div key={label} className={styles.unit}>
              <dt>{label}</dt>
              <dd><span key={label === "Seconds" ? value : label} className={label === "Seconds" ? styles.seconds : undefined}>
                {String(value).padStart(2, "0")}
              </span></dd>
            </div>
          ))}
        </dl>
        <time className={styles.hidden} dateTime={launchAt}>Launches {launchAt}</time>
      </div>
    </section>
  );
}
