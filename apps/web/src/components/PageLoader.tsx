"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import DecryptedText from "@/components/DecryptedText";

export function PageLoader() {
  const [visible, setVisible] = useState(false);
  const [fillPct, setFillPct] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.sessionStorage.getItem("brim_intro_seen") === "1") {
      return;
    }
    setVisible(true);
    let cancelled = false;
    import("ldrs")
      .then(({ ring2 }) => {
        if (!cancelled) ring2.register();
      })
      .catch(() => {});

    const step1 = setTimeout(() => setFillPct(68), 80);
    const step2 = setTimeout(() => setFillPct(100), 320);
    const done = setTimeout(() => {
      window.sessionStorage.setItem("brim_intro_seen", "1");
      setVisible(false);
    }, 760);

    return () => {
      cancelled = true;
      clearTimeout(step1);
      clearTimeout(step2);
      clearTimeout(done);
    };
  }, []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, y: "-100%" }}
          transition={{ duration: 0.45, ease: [0.76, 0, 0.24, 1] }}
          className="pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0E0F11] text-[#EDEDED]"
          aria-hidden="true"
        >
          <div className="relative flex flex-col items-center gap-4">
            <div className="relative h-14 w-12 overflow-hidden rounded-b-lg border border-white/15 bg-[#141415]">
              <div
                className="absolute inset-x-0 bottom-0 bg-[#10B981]/30 transition-all duration-300 ease-out"
                style={{ height: `${fillPct}%` }}
              />
              <div
                className="absolute inset-x-0 h-[2px] bg-[#10B981] transition-all duration-300 ease-out"
                style={{ bottom: `${fillPct}%` }}
              />
            </div>
            <div className="flex items-center gap-2.5 text-xs text-[#A1A1A6]">
              <span className="font-mono-tabular">
                <DecryptedText text="ARMING EDGE GATEWAY" animateOn="view" speed={35} />
              </span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
