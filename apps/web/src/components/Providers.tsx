"use client";

import { ReactNode, useEffect } from "react";
import Lenis from "lenis";
import { ThemeProvider } from "next-themes";
import NextTopLoader from "nextjs-toploader";
import { CursorGlow } from "@/components/CursorGlow";

export function Providers({ children }: { children: ReactNode }) {
  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.1,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });
    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);
    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
      <NextTopLoader color="#10B981" height={2} showSpinner={false} />
      <CursorGlow />
      {children}
    </ThemeProvider>
  );
}
