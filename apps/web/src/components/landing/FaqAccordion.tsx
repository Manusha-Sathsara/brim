"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

export interface FaqItem {
  q: string;
  a: string;
}

export function FaqAccordion({ items }: { items: FaqItem[] }) {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <div className="mt-10 divide-y divide-black/10 border-y border-black/10 dark:divide-white/10 dark:border-white/10">
      {items.map((item, idx) => {
        const isOpen = openIdx === idx;
        return (
          <div
            key={item.q}
            className={`group relative transition-colors duration-200 ${
              isOpen ? "bg-[#10B981]/[0.05]" : "hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"
            }`}
          >
            <div
              className={`absolute bottom-0 left-0 top-0 w-0.5 transition-all duration-300 ${
                isOpen ? "bg-[#10B981] opacity-100" : "bg-transparent opacity-0"
              }`}
            />
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenIdx(isOpen ? null : idx)}
              className="flex w-full items-center justify-between gap-4 px-4 py-5 text-left"
            >
              <span className="text-base font-semibold tracking-tight text-[#171717] transition-colors group-hover:text-[#059669] dark:text-[#EDEDED] dark:group-hover:text-[#34D399]">
                {item.q}
              </span>
              <motion.span
                animate={{ rotate: isOpen ? 180 : 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 26 }}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors ${
                  isOpen
                    ? "border-[#10B981]/50 bg-[#10B981]/15 text-[#059669] dark:text-[#34D399]"
                    : "border-black/15 text-[#525252] dark:border-white/15 dark:text-[#A1A1A6]"
                }`}
              >
                <ChevronDown className="h-4 w-4" />
              </motion.span>
            </button>

            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  key="content"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <p className="px-4 pb-5 pr-12 text-sm leading-relaxed text-[#525252] dark:text-[#A1A1A6]">
                    {item.a}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
