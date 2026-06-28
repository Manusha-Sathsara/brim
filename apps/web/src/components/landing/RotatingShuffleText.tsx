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
    <span className={`block overflow-hidden py-0.5 ${className}`}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={current}
          initial={{ opacity: 0, y: 18, filter: "blur(6px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -16, filter: "blur(6px)" }}
          transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
          className="inline-block bg-gradient-to-r from-[#10B981] via-[#34D399] to-[#06B6D4] bg-clip-text text-transparent"
        >
          {current}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
