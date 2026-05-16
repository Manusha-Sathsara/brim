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

