"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export function CoverCountdown({ launchAt, initialTime }: { launchAt: string; initialTime: number }) {
  const router = useRouter();
  const [now, setNow] = useState(initialTime);
  const deadline = Date.parse(launchAt);
  const refreshedDeadline = useRef<number | null>(null);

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
    <div className="cover-countdown">
      <h2>Coming Soon</h2>
      <dl aria-label="Time until collection launch" className="cover-countdown-units">
        {units.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{String(value).padStart(2, "0")}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
