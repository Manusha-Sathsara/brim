"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

interface RotatingShuffleTextProps {
  words?: string[];
  intervalMs?: number;
  className?: string;
}

export function RotatingShuffleText({
  words = ["production AI", "agent fleets", "LLM workflows", "AI startups"],
  intervalMs = 2800,
  className = "",
}: RotatingShuffleTextProps) {
  const [index, setIndex] = useState(0);
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (prefersReduced || words.length <= 1) return;

    const cycle = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % words.length);
    }, intervalMs);
    return () => window.clearInterval(cycle);
  }, [words.length, intervalMs, prefersReduced]);

  const current = words[index] ?? words[0];

  if (prefersReduced) {
    return (
      <span
        className={`block min-h-[1.15em] bg-gradient-to-r from-[#10B981] via-[#34D399] to-[#06B6D4] bg-clip-text text-transparent ${className}`}
      >
        {words[0]}
      </span>
    );
  }

  return (
    <span
      className={`inline-block bg-gradient-to-r from-[#10B981] via-[#34D399] to-[#06B6D4] bg-clip-text text-transparent ${className}`}
    >
      {display}
    </span>
  );
}
