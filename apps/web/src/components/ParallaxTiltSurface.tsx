"use client";

import { ReactNode, useRef, useState } from "react";

interface ParallaxTiltSurfaceProps {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
  glareColor?: string;
}

export function ParallaxTiltSurface({
  children,
  className = "",
  maxTilt = 7,
  glareColor = "rgba(16, 185, 129, 0.16)",
}: ParallaxTiltSurfaceProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, hovered: false });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(rect.width, 1);
    const py = (e.clientY - rect.top) / Math.max(rect.height, 1);
    setTilt({
      rx: (0.5 - py) * 2 * maxTilt,
      ry: (px - 0.5) * 2 * maxTilt,
      gx: px * 100,
      gy: py * 100,
      hovered: true,
    });
  };

  const handleLeave = () => {
    setTilt((prev) => ({ ...prev, rx: 0, ry: 0, hovered: false }));
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={{
        transform: `perspective(900px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg) scale(${tilt.hovered ? 1.015 : 1})`,
        transition: tilt.hovered ? "transform 120ms ease-out" : "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
        transformStyle: "preserve-3d",
      }}
      className={`relative overflow-hidden ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-300"
        style={{
          opacity: tilt.hovered ? 1 : 0,
          background: `radial-gradient(320px circle at ${tilt.gx}% ${tilt.gy}%, ${glareColor}, transparent 65%)`,
        }}
      />
      {children}
    </div>
  );
}
