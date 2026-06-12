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
        {
          cx: width * (0.28 + Math.cos(t * 0.6) * 0.05) + (smoothX - 0.5) * 55,
          cy: height * (0.62 + Math.sin(t * 0.7) * 0.05) + (smoothY - 0.5) * 55,
          r: Math.max(width, height) * 0.32,
          c0: `rgba(6, 182, 212, ${0.12 * intensity})`,
          c1: `rgba(16, 185, 129, ${0.03 * intensity})`,
        },
        {
          cx: smoothX * width,
          cy: smoothY * height,
          r: Math.max(width, height) * 0.19,
          c0: `rgba(52, 211, 153, ${0.075 * intensity})`,
          c1: `rgba(16, 185, 129, 0)`,
        },
      ];

      for (const b of blobs) {
        const g = ctx.createRadialGradient(b.cx, b.cy, 0, b.cx, b.cy, b.r);
        g.addColorStop(0, b.c0);
        g.addColorStop(0.55, b.c1);
        g.addColorStop(1, "rgba(16, 185, 129, 0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      }

      // ReactBits-inspired organic luminous ribbons flowing behind stage
      const threadCount = variant === "dashboard" ? 3 : 6;
      for (let i = 0; i < threadCount; i++) {
        ctx.beginPath();
        const baseY = height * (0.24 + i * (0.55 / threadCount));
        for (let x = 0; x <= width; x += 24) {
          const nx = x / width;
          const distCursor = Math.hypot(nx - smoothX, baseY / height - smoothY);
          const pull = Math.max(0, 1 - distCursor * 2.2) * (smoothY - baseY / height) * 90;
          const wave =
            Math.sin(nx * 4.5 + t * (1 + i * 0.14) + i) * 26 +
            Math.cos(nx * 7.2 - t * 0.8 + i * 1.3) * 12 +
            pull;
          const py = baseY + wave;
          if (x === 0) ctx.moveTo(x, py);
          else ctx.lineTo(x, py);
        }
        ctx.strokeStyle =
          i % 2 === 0
            ? `rgba(16, 185, 129, ${(0.18 - i * 0.015) * intensity})`
            : `rgba(52, 211, 153, ${(0.12 - i * 0.01) * intensity})`;
        ctx.lineWidth = i === 0 ? 1.4 : 1;
        ctx.stroke();
      }

      // Soft energy micro-particles reacting near cursor
      for (const p of particles) {
        if (!reduced) {
          p.x = (p.x + p.vx + 1) % 1;
          p.y = (p.y + p.vy + 1) % 1;
        }
        const px = p.x * width;
        const py = p.y * height;
        const near = Math.max(0, 1 - Math.hypot(p.x - smoothX, p.y - smoothY) * 3.5);
        const alpha = (0.14 + 0.14 * Math.sin(t * 2 + p.phase) + near * 0.35) * intensity;
        ctx.beginPath();
        ctx.arc(px, py, p.r + near * 1.1, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(52, 211, 153, ${Math.max(0, alpha)})`;
        ctx.fill();
      }

      if (!reduced) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMouseMove);
      window.cancelAnimationFrame(rafId);
    };
  }, [variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  );
}
