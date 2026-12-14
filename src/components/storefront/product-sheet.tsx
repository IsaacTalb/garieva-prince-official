"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type PointerEvent, type ReactNode } from "react";
import { LiquidMaterial, glassHostClass } from "@/components/ui/liquid-material";
import styles from "./product-detail.module.css";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function ProductSheet({ open, title, children, onClose, hideTitle = false }: {
  open: boolean; title: string; hideTitle?: boolean; children: ReactNode; onClose(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const gesture = useRef<{ id: number; start: number; offset: number } | null>(null);
  const frame = useRef(0);
  const backdropDown = useRef(false);
  const headingId = useId();

  useEffect(() => {
    const element = dialog.current;
    const panel = surface.current;
    if (!element) return;
    if (!open) {
      if (element.open) element.close();
      return;
    }
    if (!element.open) element.showModal();
    if (!reduced()) {
      const start = performance.now();
      panel?.style.setProperty("--sheet-shift", "28px");
      const enter = (now: number) => {
        const t = (now - start) / 1000;
        const displacement = 28 * (1 + 19 * t) * Math.exp(-19 * t);
        if (t > 0.45 || reduced() || displacement < 0.3) {
          panel?.style.removeProperty("--sheet-shift");
          return;
        }
        panel?.style.setProperty("--sheet-shift", `${displacement}px`);
        frame.current = requestAnimationFrame(enter);
      };
      frame.current = requestAnimationFrame(enter);
    }
    return () => {
      cancelAnimationFrame(frame.current);
      panel?.style.removeProperty("--sheet-shift");
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      if (surface.current) surface.current.scrollTop = 0;
      heading.current?.focus({ preventScroll: true });
    }
  }, [open, title]);

  function grab(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || event.pointerType === "mouse") return;
    cancelAnimationFrame(frame.current);
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { id: event.pointerId, start: event.clientY, offset: 0 };
  }

  function pull(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (current?.id !== event.pointerId) return;
    current.offset = Math.max(0, event.clientY - current.start);
    if (!reduced()) surface.current?.style.setProperty("--sheet-shift", `${current.offset}px`);
  }

  function release(event: PointerEvent<HTMLDivElement>, dismiss: boolean) {
    const current = gesture.current;
    if (current?.id !== event.pointerId) return;
    gesture.current = null;
    if (dismiss && current.offset > 72) {
      dialog.current?.close();
      return;
    }
    const start = performance.now();
    const spring = (now: number) => {
      const t = (now - start) / 1000;
      const displacement = current.offset * (1 + 22 * t) * Math.exp(-22 * t);
      if (t > 0.45 || reduced() || displacement < 0.3) {
        surface.current?.style.removeProperty("--sheet-shift");
        return;
      }
      surface.current?.style.setProperty("--sheet-shift", `${displacement}px`);
      frame.current = requestAnimationFrame(spring);
    };
    frame.current = requestAnimationFrame(spring);
  }

  return (
    <dialog ref={dialog} className={styles.sheet} aria-labelledby={headingId}
      onPointerDown={(event) => { backdropDown.current = event.target === event.currentTarget; }}
      onClick={(event) => { if (backdropDown.current && event.target === event.currentTarget) dialog.current?.close(); }}
      onClose={() => {
        gesture.current = null;
        onClose();
      }}>
      <div ref={surface} className={`${styles.sheetSurface} ${glassHostClass}`} data-gp-glass="panel">
        <LiquidMaterial show={open} radius={30} />
        <div className={styles.sheetGrab} aria-hidden="true" onPointerDown={grab} onPointerMove={pull}
          onPointerUp={(event) => release(event, true)} onPointerCancel={(event) => release(event, false)}
          onLostPointerCapture={(event) => release(event, false)}><span /></div>
        <header className={styles.sheetHeader} data-compact={hideTitle || undefined}>
          <h2 ref={heading} tabIndex={-1} id={headingId} className={hideTitle ? "sr-only" : undefined}>{title}</h2>
          <form method="dialog"><button type="submit" className={styles.iconControl} aria-label="Close product options"><X size={19} aria-hidden="true" /></button></form>
        </header>
        {open && children}
      </div>
    </dialog>
  );
}
