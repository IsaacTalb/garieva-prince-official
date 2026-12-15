import type { CampaignCover as Cover } from "@/schemas/campaign-cover";
import styles from "./campaign-cover.module.css";

export function CampaignCover({ cover, onMediaError }: { cover: Cover; onMediaError?: () => void }) {
  const position = { objectPosition: `${cover.focal_x}% ${cover.focal_y}%` };
  return (
    <div className={styles.frame}>
      {cover.media_type === "video"
        ? <video src={cover.media_url} aria-label={cover.alt_text || "Campaign cover video"} controls muted playsInline preload="metadata" style={position} onError={onMediaError} />
        // eslint-disable-next-line @next/next/no-img-element -- already published CDN asset, with GIF support
        : <img src={cover.media_url} alt={cover.alt_text ?? ""} loading="lazy" decoding="async" style={position} onError={onMediaError} />}
    </div>
  );
}
