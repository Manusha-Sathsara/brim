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
        orbRef.current.style.transform = `translate3d(${curX - 240}px, ${curY - 240}px, 0)`;
      }
      rafId = window.requestAnimationFrame(tick);
    };

