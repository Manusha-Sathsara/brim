"use client";

import { useEffect, useState } from "react";

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#$%";

interface RotatingShuffleTextProps {
  words?: string[];
  intervalMs?: number;
  className?: string;
}

export function RotatingShuffleText({
  words = ["production AI", "agent fleets", "LLM workflows", "AI startups", "production AI"],
  intervalMs = 3000,
  className = "",
}: RotatingShuffleTextProps) {
  const [index, setIndex] = useState(0);
  const [display, setDisplay] = useState(words[0]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const cycle = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % words.length);
    }, intervalMs);
    return () => window.clearInterval(cycle);
  }, [words.length, intervalMs]);

  useEffect(() => {
    const target = words[index];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setDisplay(target);
      return;
    }

    let step = 0;
    const totalSteps = target.length;
    const timer = window.setInterval(() => {
      step += 0.65;
      const locked = Math.floor(step);
      const next = target
        .split("")
        .map((ch, idx) => {
          if (ch === " ") return " ";
          if (idx < locked) return ch;
          return GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        })
        .join("");
      setDisplay(next);
      if (locked >= totalSteps) {
        setDisplay(target);
        window.clearInterval(timer);
      }
    }, 34);

    return () => window.clearInterval(timer);
  }, [index, words]);

  return (
    <span
      className={`inline-block bg-gradient-to-r from-[#10B981] via-[#34D399] to-[#06B6D4] bg-clip-text text-transparent ${className}`}
    >
      {display}
    </span>
  );
}
