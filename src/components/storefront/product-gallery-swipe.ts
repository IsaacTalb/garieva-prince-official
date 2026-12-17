"use client";

import { useEffect, useRef, type PointerEvent, type RefObject } from "react";

type SwipeGesture = {
  id: number; startX: number; startY: number; lastX: number; lastAt: number;
  mode: "pending" | "swipe" | "scroll"; velocity: number; startOffset: number;
};

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(value, limit));
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useProductGallerySwipe({
  enabled,
  onStep,
  layer,
}: {
  enabled: boolean;
  onStep: (step: -1 | 1) => boolean;
  layer: RefObject<HTMLDivElement | null>;
}) {
  const gesture = useRef<SwipeGesture | null>(null);
  const frame = useRef(0);
  const position = useRef(0);

  function move(offset: number) {
    position.current = offset;
    layer.current?.style.setProperty("--pdp-swipe-x", `${offset}px`);
  }

  function settle(offset: number, velocity: number) {
    cancelAnimationFrame(frame.current);
    if (reducedMotion() || Math.abs(offset) < 0.5) {
      move(0);
      return;
    }
    move(offset);
    const start = performance.now();
    const omega = 18;
    // Exact critically damped solution. Keep the release velocity, constrained against overshoot.
    const v = clamp(velocity, Math.abs(offset) * omega * 0.85);
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      const x = (offset + (v + omega * offset) * t) * Math.exp(-omega * t);
      if (reducedMotion() || t >= 0.45 || Math.abs(x) < 0.25) { move(0); return; }
      move(x);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!enabled || !event.isPrimary || event.button !== 0 || gesture.current
      || (event.target instanceof Element && event.target.closest("button,a,input,select,textarea,video,[role=button]"))) return;
    cancelAnimationFrame(frame.current);
    gesture.current = {
      id: event.pointerId, startX: event.clientX, startY: event.clientY, lastX: event.clientX,
      lastAt: event.timeStamp, mode: "pending", velocity: 0, startOffset: position.current,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId || active.mode === "scroll") return;
    const x = event.clientX - active.startX;
    const y = event.clientY - active.startY;
    if (active.mode === "pending") {
      if (Math.max(Math.abs(x), Math.abs(y)) < 9) return;
      if (Math.abs(y) > Math.abs(x) * 1.1) {
        active.mode = "scroll";
        settle(position.current, 0);
        return;
      }
      if (Math.abs(x) <= Math.abs(y) * 1.1) return;
      active.mode = "swipe";
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const elapsed = event.timeStamp - active.lastAt;
    if (elapsed > 0) active.velocity = active.velocity * 0.35 + (event.clientX - active.lastX) / elapsed * 650;
    active.lastX = event.clientX;
    active.lastAt = event.timeStamp;
    if (!reducedMotion()) move(clamp(x * 0.32 + active.startOffset, 88));
  }

  function end(event: PointerEvent<HTMLDivElement>, commit: boolean) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    gesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const x = event.clientX - active.startX;
    const velocity = event.timeStamp - active.lastAt < 95 ? active.velocity : 0;
    const strongSwipe = Math.abs(x) >= 56 || (Math.abs(x) >= 24 && Math.abs(velocity) >= 550 && Math.sign(x) === Math.sign(velocity));
    if (commit && active.mode === "swipe" && strongSwipe && onStep(x < 0 ? 1 : -1)) {
      settle(-Math.sign(x) * 36, velocity * 0.4);
    } else {
      settle(position.current, active.mode === "swipe" ? velocity * 0.1 : 0);
    }
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => end(event, true),
    onPointerCancel: (event: PointerEvent<HTMLDivElement>) => end(event, false),
    onLostPointerCapture: (event: PointerEvent<HTMLDivElement>) => {
      // Touch implicitly captures the image first. Its loss bubbles when the stage
      // takes over, and must not cancel the very swipe that triggered the transfer.
      if (event.currentTarget === event.target) end(event, false);
    },
    onPointerLeave: (event: PointerEvent<HTMLDivElement>) => {
      if (gesture.current?.mode === "pending") end(event, false);
    },
  };
}
