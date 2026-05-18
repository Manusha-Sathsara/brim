"use client";

import { useEffect, useRef } from "react";

interface FluidAuraBgProps {
  variant?: "hero" | "auth" | "dashboard";
  className?: string;
}

export function FluidAuraBg({ variant = "hero", className = "" }: FluidAuraBgProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let pointerX = 0.65;
    let pointerY = 0.45;
    let smoothX = 0.65;
    let smoothY = 0.45;

    const intensity = variant === "hero" ? 1 : variant === "auth" ? 0.85 : 0.36;

    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      if (!rect) return;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = Math.max(rect.width, 320);
      height = Math.max(rect.height, 260);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const onMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      pointerY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    };

    const particles = Array.from({ length: variant === "dashboard" ? 18 : 34 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      r: 1 + (i % 3) * 0.6,
      vx: ((i % 2 === 0 ? 1 : -1) * (0.00018 + (i % 5) * 0.00004)),
      vy: -(0.00022 + (i % 4) * 0.00005),
      phase: i * 0.7,
    }));

    const drawFrame = (now: number) => {
      const t = now * 0.00055;
      smoothX += (pointerX - smoothX) * 0.06;
      smoothY += (pointerY - smoothY) * 0.06;

      ctx.clearRect(0, 0, width, height);

      // Primary fluid emerald wave tied smoothly to cursor + ambient breathing
      const blobs = [
        {
          cx: width * (variant === "hero" ? 0.74 : 0.45) + (smoothX - 0.5) * 90 + Math.sin(t) * 32,
          cy: height * 0.48 + (smoothY - 0.5) * 70 + Math.cos(t * 0.8) * 26,
          r: Math.max(width, height) * (variant === "dashboard" ? 0.34 : 0.42),
          c0: `rgba(16, 185, 129, ${0.22 * intensity})`,
          c1: `rgba(5, 150, 105, ${0.07 * intensity})`,
        },
