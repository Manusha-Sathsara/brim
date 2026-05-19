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

