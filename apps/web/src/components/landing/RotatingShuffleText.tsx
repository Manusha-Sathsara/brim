"use client";

import { useEffect, useState } from "react";

interface RotatingShuffleTextProps {
  words?: string[];
  typingSpeedMs?: number;
  deletingSpeedMs?: number;
  pauseMs?: number;
  className?: string;
}

export function RotatingShuffleText({
  words = ["production AI", "agent fleets", "LLM workflows", "AI startups"],
  typingSpeedMs = 72,
  deletingSpeedMs = 42,
  pauseMs = 1800,
  className = "",
}: RotatingShuffleTextProps) {
  const [wordIndex, setWordIndex] = useState(0);
  const [charCount, setCharCount] = useState(words[0]?.length ?? 0);
  const [isDeleting, setIsDeleting] = useState(false);

  const currentWord = words[wordIndex] ?? "";

  useEffect(() => {
    if (words.length <= 1) return;

    let delay = typingSpeedMs;
    if (!isDeleting && charCount === currentWord.length) {
      delay = pauseMs;
    } else if (isDeleting && charCount === 0) {
      delay = 220;
    } else if (isDeleting) {
      delay = deletingSpeedMs;
    }

    const timer = window.setTimeout(() => {
      if (!isDeleting && charCount === currentWord.length) {
        setIsDeleting(true);
      } else if (isDeleting && charCount > 0) {
        setCharCount((c) => c - 1);
      } else if (isDeleting && charCount === 0) {
        setIsDeleting(false);
        setWordIndex((i) => (i + 1) % words.length);
      } else {
        setCharCount((c) => c + 1);
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [wordIndex, charCount, isDeleting, currentWord, words.length, typingSpeedMs, deletingSpeedMs, pauseMs]);

  return (
    <span className={`block ${className}`}>
      <span className="bg-gradient-to-r from-[#10B981] via-[#34D399] to-[#06B6D4] bg-clip-text text-transparent">
        {currentWord.slice(0, charCount)}
      </span>
      <span
        aria-hidden="true"
        className="ml-1 inline-block h-[0.86em] w-[3px] align-[-0.08em] rounded-full bg-[#10B981]"
      />
    </span>
  );
}
