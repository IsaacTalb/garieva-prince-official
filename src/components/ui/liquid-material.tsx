"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { LiquidGlass } from "simple-liquid-glass";
import type { LiquidGlassInteractive } from "simple-liquid-glass/interactive";
import styles from "./liquid-material.module.css";

const opaqueQuery = "(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)";
const motionQuery = "(prefers-reduced-motion: reduce)";
const finePointerQuery = "(hover: hover) and (pointer: fine)";
const mobileQuery = "(max-width: 767px)";
const desktopQuery = "(min-width: 1024px)";
const allQueries = [opaqueQuery, motionQuery, finePointerQuery, mobileQuery, desktopQuery];

function subscribe(callback: () => void) {
  const queries = allQueries.map((query) => window.matchMedia(query));
  queries.forEach((query) => query.addEventListener("change", callback));
  return () => queries.forEach((query) => query.removeEventListener("change", callback));
}

function getPreferences() {
  return allQueries.reduce((bits, query, index) => bits | (window.matchMedia(query).matches ? 1 << index : 0), 0);
}

const getServerPreferences = () => -1;
const lensBounds: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" };

export const glassHostClass = styles.host;
export const glassDisplayClass = styles.display;
export const glassWordmarkClass = styles.wordmark;

export function LiquidMaterial({
  tone = "light", radius = 22, viewport = "all", show = true,
}: {
  tone?: "light" | "dark" | "ice";
  radius?: number;
  viewport?: "all" | "mobile" | "desktop";
  show?: boolean;
}) {
  const backdrop = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const prefs = useSyncExternalStore(subscribe, getPreferences, getServerPreferences);
  const enabled = show && prefs >= 0 && !(prefs & 1)
    && (viewport === "all" || Boolean(prefs & (viewport === "mobile" ? 8 : 16)));
  if (!enabled) return null;

  return (
    <div ref={layer} className={styles.layer} data-tone={tone} aria-hidden="true" data-gp-optics="layer">
      {/* Bounded, decorative siblings: the renderer never snapshots account forms, customer data, or the document. */}
      <div ref={backdrop} className={styles.lensBackdrop} />
      <LiquidGlass
        backdropRef={backdrop} radius={radius} material="clear" maxScale={1.2}
        renderer="auto" webglScene="off" reveal="immediate"
        saturation={tone === "ice" ? 128 : 106} blur={tone === "ice" ? 12 : 3}
        background={tone === "dark" ? "rgba(23,22,24,0.76)"
          : tone === "ice" ? "rgba(255,255,255,0.48)" : "rgba(255,255,255,0.74)"}
        autoTextColor={false} style={lensBounds}
        onDiagnosticsChange={({ strategy }) => { if (layer.current) layer.current.dataset.gpRenderer = strategy; }}
      />
    </div>
  );
}

/** A single pointer-reactive secondary surface. Keep primary actions and nested controls opaque. */
export function LiquidSecondaryAction({ children }: { children: ReactNode }) {
  const backdrop = useRef<HTMLDivElement>(null);
  const prefs = useSyncExternalStore(subscribe, getPreferences, getServerPreferences);
  const optical = prefs >= 0 && !(prefs & 1);
  const interactive = optical && !(prefs & 2) && Boolean(prefs & 4);
  const [InteractiveLens, setInteractiveLens] = useState<typeof LiquidGlassInteractive | null>(null);
  useEffect(() => {
    if (!interactive) return;
    let active = true;
    void import("simple-liquid-glass/interactive")
      .then(({ LiquidGlassInteractive: Component }) => { if (active) setInteractiveLens(() => Component); })
      .catch(() => { /* The static lens still provides a usable surface. */ });
    return () => { active = false; };
  }, [interactive]);
  const lens = {
    backdropRef: backdrop, radius: 12, material: "clear" as const, maxScale: 1.2,
    renderer: "auto" as const, reveal: "immediate" as const, blur: 2,
    background: "rgba(255,255,255,0.8)", autoTextColor: false,
  };
  return (
    <div className={styles.secondary}>
      {optical && <div ref={backdrop} className={styles.secondaryBackdrop} aria-hidden="true" />}
      {interactive && InteractiveLens ? (
        // v6 integrates v' = d * (v + k * (target - x)); k=.0625 and d=.64 give equal
        // characteristic roots .8 for a critically damped, interruptible pointer response.
        <InteractiveLens {...lens} className={styles.secondaryLens}
          stiffness={0.0625} damping={0.64} elasticity={0.08} maxShift={2}
          liquidTrigger="hover" followPointer clickRipple={false}>
          {children}
        </InteractiveLens>
      ) : optical ? (
        <LiquidGlass {...lens} className={styles.secondaryLens}>{children}</LiquidGlass>
      ) : <div className={styles.secondaryLens}>{children}</div>}
    </div>
  );
}
