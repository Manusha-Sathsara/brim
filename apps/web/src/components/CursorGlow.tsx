"use client";

import { useEffect, useRef } from "react";

export function CursorGlow() {
  const orbRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!finePointer || reduced) return;

    let targetX = -400;
    let targetY = -400;
    let curX = -400;
    let curY = -400;
    let visible = false;
    let rafId = 0;

    const onMove = (e: MouseEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      if (!visible && orbRef.current) {
        curX = targetX;
        curY = targetY;
        visible = true;
        orbRef.current.style.opacity = "1";
      }
    };

    const onLeave = () => {
      visible = false;
      if (orbRef.current) orbRef.current.style.opacity = "0";
    };

    const tick = () => {
      curX += (targetX - curX) * 0.16;
      curY += (targetY - curY) * 0.16;
      if (orbRef.current) {
        orbRef.current.style.transform = `translate3d(${curX - 160}px, ${curY - 160}px, 0)`;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    document.addEventListener("mouseleave", onLeave);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseleave", onLeave);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      ref={orbRef}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-30 h-[320px] w-[320px] rounded-full opacity-0 transition-opacity duration-300"
      style={{
        background:
          "radial-gradient(circle, rgba(16, 185, 129, 0.14) 0%, rgba(16, 185, 129, 0.055) 36%, rgba(6, 182, 212, 0.018) 58%, transparent 72%)",
        filter: "blur(10px)",
      }}
    />
  );
}
