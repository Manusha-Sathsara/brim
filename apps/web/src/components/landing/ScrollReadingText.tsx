"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";

function Word({
  word,
  progress,
  range,
}: {
  word: string;
  progress: MotionValue<number>;
  range: [number, number];
}) {
  const opacity = useTransform(progress, range, [0.22, 1]);
  return (
    <motion.span style={{ opacity }} className="mr-[0.26em] inline-block text-current">
      {word}
    </motion.span>
  );
}

export function ScrollReadingText({ text, className = "" }: { text: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 0.85", "end 0.45"],
  });

  const words = text.split(" ");
  return (
    <p ref={ref} className={`flex flex-wrap leading-[1.25] tracking-tight ${className}`}>
      {words.map((word, idx) => {
        const start = idx / words.length;
        const end = Math.min(1, start + 1 / words.length);
        return <Word key={`${word}-${idx}`} word={word} progress={scrollYProgress} range={[start, end]} />;
      })}
    </p>
  );
}
