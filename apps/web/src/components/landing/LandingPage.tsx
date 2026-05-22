"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  Cpu,
  KeyRound,
  Layers,
  Lock,
  Menu,
  Play,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { motion, useScroll, useTransform } from "motion/react";
import NumberFlow from "@number-flow/react";
import { BrimLogo } from "@/components/BrimLogo";
import CountUp from "@/components/CountUp";
import DecryptedText from "@/components/DecryptedText";
import { FluidAuraBg } from "@/components/FluidAuraBg";
import { ParallaxTiltSurface } from "@/components/ParallaxTiltSurface";
import SpotlightCard from "@/components/SpotlightCard";
import { ThemeToggle } from "@/components/ThemeToggle";
import TiltedCard from "@/components/TiltedCard";
import { AiProviderLogos } from "@/components/landing/AiProviderLogos";
import { ScrollReadingText } from "@/components/landing/ScrollReadingText";

const HeroVessel3D = dynamic(
  () => import("@/components/landing/HeroVessel3D").then((m) => m.HeroVessel3D),
  { ssr: false },
);

type CodeLang = "Python" | "TypeScript" | "curl";

const PLAYGROUND_SNIPPETS: Record<CodeLang, string> = {
  Python: `from openai import OpenAI\n\nclient = OpenAI(\n    base_url="https://api.brim.dev/v1",\n    api_key="brm_vk_prod_94a8",\n)`,
  TypeScript: `import OpenAI from "openai";\n\nconst client = new OpenAI({\n  baseURL: "https://api.brim.dev/v1",\n  apiKey: "brm_vk_prod_94a8",\n});`,
  curl: `curl https://api.brim.dev/v1/chat/completions \\\n  -H "Authorization: Bearer brm_vk_prod_94a8" \\\n  -d '{"model":"gpt-4o-mini","messages":[{"role":"user","content":"Hello"}]}'`,
};

const FAQ_ITEMS = [
  {
    q: "How much latency does Brim add to streaming responses?",
    a: "Under 12 ms at P95. Redis Lua spend checks and sliding-window loop detection run before the request leaves the edge, and SSE chunks pass directly to the client with zero buffering.",
  },
  {
    q: "Do we have to give Brim our raw OpenAI or Anthropic master keys?",
    a: "No. Choose Zero-Custody Pass-Through and Brim never stores your upstream secret at all—only the hashed virtual policy key. Or choose Envelope Vault where keys unwrap strictly inside proxy RAM.",
  },
  {
    q: "What happens if Brim itself goes down?",
    a: "Brim's lightweight fail-open SDK routes directly to your upstream AI provider after an 800 ms connect timeout on 5xx/network errors—never on intentional 429 budget or loop blocks.",
  },
  {
    q: "Can we self-host inside our own AWS, Azure, or Kubernetes VPC?",
    a: "Yes. Run the Brim proxy container in BYOC mode inside your private network; only anonymous token metadata hashes leave for dashboard rollups.",
  },
  {
    q: "How does semantic caching avoid mixing data across customers?",
    a: "Every vector lookup executes inside a tenant-hash partitioned pgvector table gated by PostgreSQL FORCE ROW LEVEL SECURITY and explicit virtual-key/temperature/tool isolation.",
  },
];

export function LandingPage() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pointer, setPointer] = useState({ x: 50, y: 50, nx: 0, ny: 0 });
  const [lang, setLang] = useState<CodeLang>("Python");
  const [simCount, setSimCount] = useState(0);
  const [annual, setAnnual] = useState(true);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const vesselY = useTransform(heroScroll, [0, 1], [0, 64]);
  const cardsY = useTransform(heroScroll, [0, 1], [0, -48]);
  const bentoLeftY = useTransform(heroScroll, [0, 1], [0, -24]);
  const bentoRightY = useTransform(heroScroll, [0, 1], [0, 24]);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;
    setPointer({
      x: px,
      y: py,
      nx: (px - 50) / 50,
      ny: (py - 50) / 50,
    });
  };

  const runLoopSimulation = () => {
    setSimCount((prev) => (prev >= 7 ? 1 : prev + 1));
  };

  const savedUsd = simCount >= 7 ? 42.1 : Number((simCount * 0.42).toFixed(2));

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#171717] dark:bg-[#0E0F11] dark:text-[#EDEDED]">
      {/* Responsive Navbar */}
      <header className="sticky top-0 z-40 border-b border-black/10 bg-[#FAFAFA]/85 backdrop-blur-md dark:border-white/10 dark:bg-[#0E0F11]/85">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="text-current">
            <BrimLogo />
          </Link>

          <nav className="hidden items-center gap-7 text-sm text-[#525252] dark:text-[#A1A1A6] md:flex">
            <a href="#playground" className="transition-colors hover:text-current">How it works</a>
            <a href="#architecture" className="transition-colors hover:text-current">Architecture</a>
            <a href="#security" className="transition-colors hover:text-current">Security</a>
            <a href="#pricing" className="transition-colors hover:text-current">Pricing</a>
            <a href="#faq" className="transition-colors hover:text-current">FAQ</a>
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            <ThemeToggle />
            <Link href="/login" className="px-3 py-1.5 text-sm text-[#525252] transition-colors hover:text-current dark:text-[#A1A1A6]">
              Log in
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-[#171717] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-black dark:bg-[#EDEDED] dark:text-[#0E0F11] dark:hover:bg-white"
            >
              Start free
            </Link>
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <ThemeToggle />
            <button
              type="button"
              aria-label="Toggle menu"
              onClick={() => setMobileOpen((o) => !o)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-black/15 text-current dark:border-white/10"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div
            data-testid="mobile-nav-drawer"
            className="border-t border-black/10 bg-[#FAFAFA] px-4 py-4 dark:border-white/10 dark:bg-[#0E0F11] md:hidden"
          >
            <div className="flex flex-col gap-3 text-sm text-[#525252] dark:text-[#A1A1A6]">
              <a href="#playground" onClick={() => setMobileOpen(false)}>How it works</a>
              <a href="#architecture" onClick={() => setMobileOpen(false)}>Architecture</a>
              <a href="#security" onClick={() => setMobileOpen(false)}>Security</a>
              <a href="#pricing" onClick={() => setMobileOpen(false)}>Pricing</a>
              <a href="#faq" onClick={() => setMobileOpen(false)}>FAQ</a>
              <div className="mt-2 flex items-center gap-3 border-t border-black/10 pt-3 dark:border-white/10">
                <Link href="/login" className="text-sm text-current">Log in</Link>
                <Link
                  href="/signup"
                  className="ml-auto rounded-lg bg-[#171717] px-4 py-2 text-sm font-medium text-white dark:bg-[#EDEDED] dark:text-[#0E0F11]"
                >
                  Start free
                </Link>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Band 1: Hero (Adapts to global Dark/Light theme) with Fluid Aura Glow, Sculta 3D Vessel & Frosted HUD Cards */}
      <section
        ref={heroRef}
        onMouseMove={handleMouseMove}
        className="relative overflow-hidden bg-[#FAFAFA] pb-24 pt-14 text-[#171717] dark:bg-[#0B0C0E] dark:text-[#EDEDED] sm:pb-32 sm:pt-20"
      >
        <FluidAuraBg variant="hero" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            background: `radial-gradient(600px circle at ${pointer.x}% ${pointer.y}%, rgba(16, 185, 129, 0.16), transparent 62%)`,
          }}
        />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-12">
          {/* Left Hero Typography — NO pill above headline */}
          <div className="lg:col-span-6">
            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              className="text-4xl font-medium tracking-[-0.03em] text-current sm:text-6xl lg:text-[64px] lg:leading-[1.04]"
            >
              Hard spending limits for production AI
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.08 }}
              className="mt-5 max-w-xl text-base leading-relaxed text-[#525252] dark:text-[#A1A1A6] sm:text-lg"
            >
              Enforce strict per-key dollar caps, cut duplicate prompts with CPU semantic caching, and kill runaway agent loops at the API edge before your bill spikes.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.14 }}
              className="mt-8 flex flex-wrap items-center gap-3.5"
            >
              <Link
                href="/signup"
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#171717] px-5 text-sm font-medium text-white transition-colors hover:bg-black dark:bg-[#EDEDED] dark:text-[#0E0F11] dark:hover:bg-white"
              >
                Start free
                <ArrowRight className="h-4 w-4 stroke-[1.75]" />
              </Link>
              <a
                href="#playground"
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-black/15 bg-black/[0.03] px-5 text-sm font-medium text-current transition-colors hover:border-black/30 dark:border-white/15 dark:bg-white/[0.04] dark:hover:border-white/30"
              >
                <Play className="h-3.5 w-3.5 stroke-[1.75] text-[#10B981]" />
                View live demo
              </a>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.2 }}
            >
              <AiProviderLogos />
            </motion.div>

            <p className="mt-5 font-mono-tabular text-xs text-[#85858B]">
              One-line URL change across any AI SDK or local runner
            </p>
          </div>

          {/* Right Hero Stage: Sculta 3D Vessel + Scroll-Parallax Frosted HUD Cards */}
          <div className="relative lg:col-span-6">
            <motion.div style={{ y: vesselY }} className="relative">
              <HeroVessel3D pointerX={pointer.nx} pointerY={pointer.ny} />
            </motion.div>

            <motion.div
              style={{ y: cardsY }}
              className="mt-4 grid grid-cols-1 gap-3 sm:mt-0 sm:block"
            >
              <div className="sm:absolute sm:left-0 sm:top-5 sm:w-64">
                <ParallaxTiltSurface maxTilt={6} className="rounded-xl border border-white/15 bg-[#121417]/82 p-3.5 shadow-[0_18px_40px_rgba(0,0,0,0.45)] backdrop-blur-md">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#EDEDED]">
                      <span className="h-2 w-2 rounded-full bg-[#10B981] shadow-[0_0_8px_#10B981]" />
                      Brim Meter
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#A1A1A6]">support-bot</span>
                  </div>
                  <div className="mt-2.5 flex h-2 w-full gap-1">
                    <div className="h-full flex-1 rounded-sm bg-[#10B981]" />
                    <div className="h-full flex-1 rounded-sm bg-[#10B981]" />
                    <div className="h-full flex-1 rounded-sm bg-[#10B981]/90" />
                    <div className="h-full flex-1 rounded-sm bg-white/12" />
                  </div>
                  <div className="mt-2 flex items-center justify-between font-mono-tabular text-xs">
                    <span className="text-[#EDEDED]">
                      $<CountUp to={38.4} decimals={2} duration={1.4} /> / $50.00
                    </span>
                    <span className="text-[10px] tracking-wider text-[#10B981]">LIMIT ACTIVE</span>
                  </div>
                </ParallaxTiltSurface>
              </div>

              <div className="sm:absolute sm:right-0 sm:top-36 sm:w-72">
                <ParallaxTiltSurface maxTilt={6} glareColor="rgba(239, 68, 68, 0.14)" className="rounded-xl border border-white/15 bg-[#121417]/82 p-3.5 shadow-[0_18px_40px_rgba(0,0,0,0.45)] backdrop-blur-md">
                  <div className="flex items-center justify-between text-xs font-medium text-[#EDEDED]">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldAlert className="h-4 w-4 text-[#EF4444]" />
                      Loop Breaker
                    </span>
                    <span className="font-mono-tabular text-[10px] text-[#85858B]">INTERCEPTED #87</span>
                  </div>
                  <p className="mt-1.5 font-mono-tabular text-xs text-[#EF4444]">
                    <DecryptedText text="429 LOOP_DETECTED" animateOn="view" speed={25} />
                  </p>
                  <p className="mt-1 font-mono-tabular text-xs text-[#10B981]">
                    $42.10 saved · 9 ms block
                  </p>
                </ParallaxTiltSurface>
              </div>

              <div className="sm:absolute sm:bottom-2 sm:left-6 sm:w-72">
                <ParallaxTiltSurface maxTilt={5} className="rounded-xl border border-white/15 bg-[#101215]/88 p-3.5 shadow-2xl backdrop-blur-md">
                  <div className="mb-1.5 flex items-center gap-1.5 font-mono-tabular text-[11px] text-[#85858B]">
                    <span className="h-2 w-2 rounded-full bg-white/25" />
                    <span className="h-2 w-2 rounded-full bg-white/25" />
                    <span className="ml-1">config.py</span>
                  </div>
                  <pre className="overflow-x-auto font-mono-tabular text-[11px] leading-relaxed text-[#EDEDED]">
                    <code>{`client = OpenAI(\n  base_url="https://api.brim.dev/v1"\n)`}</code>
                  </pre>
                </ParallaxTiltSurface>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Band 2: Polygonal Light Contrast Band — Word-by-Word Reading Highlight + Interactive Playground */}
      <section
        id="playground"
        className="poly-section-top-right -mt-10 bg-[#FAFAFA] pb-24 pt-24 text-[#171717] dark:bg-[#F5F5F7]"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mx-auto max-w-4xl pb-16">
            <ScrollReadingText
              text="Every AI team starts with a single API key and a hope. Then one silent retry loop drains four thousand dollars before Monday morning. Brim places a deterministic financial circuit breaker in front of every call."
              className="text-2xl font-medium sm:text-4xl"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Code Switcher */}
            <div className="poly-chamfer border border-black/10 bg-white p-6 shadow-sm lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 pb-4">
                <div>
                  <h2 className="text-base font-medium text-[#171717]">Interactive Edge Playground</h2>
                  <p className="text-xs text-[#525252]">Two lines of config, zero SDK lock-in</p>
                </div>
                <div className="flex rounded-lg border border-black/10 bg-[#F4F4F5] p-0.5 text-xs">
                  {(["Python", "TypeScript", "curl"] as CodeLang[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setLang(t)}
                      className={`rounded-md px-3 py-1 font-medium transition-colors ${
                        lang === t ? "bg-white text-[#171717] shadow-xs" : "text-[#525252] hover:text-[#171717]"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <pre className="mt-4 overflow-x-auto rounded-lg border border-black/10 bg-[#FAFAFA] p-4 font-mono-tabular text-xs leading-relaxed text-[#171717]">
                <code>{PLAYGROUND_SNIPPETS[lang]}</code>
              </pre>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={runLoopSimulation}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#171717] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-black"
                >
                  <Play className="h-3.5 w-3.5 text-[#10B981]" />
                  {simCount >= 7 ? "Reset loop simulator" : `Simulate agent retry (${simCount}/7)`}
                </button>
                <span className="font-mono-tabular text-xs text-[#525252]">
                  {simCount >= 7 ? "Call #7 intercepted in 4 ms" : "Click to fire identical prompt retries"}
                </span>
              </div>
            </div>

            {/* Live Edge Response Card */}
            <div className="poly-chamfer flex flex-col justify-between border border-black/10 bg-white p-6 shadow-sm lg:col-span-5">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#525252]">Simulated Edge Outcome</span>
                  <span className="font-mono-tabular text-xs text-[#10B981]">11 ms overhead</span>
                </div>

                <div className="mt-4 font-mono-tabular text-4xl font-medium text-[#171717]">
                  $<NumberFlow value={savedUsd} format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} />
                </div>
                <p className="mt-1 text-xs text-[#525252]">Prevented spend in current simulation</p>
              </div>

              <div
                className={`mt-6 rounded-lg border p-4 font-mono-tabular text-xs ${
                  simCount >= 7
                    ? "border-[#EF4444]/30 bg-[#EF4444]/5 text-[#B91C1C]"
                    : "border-[#10B981]/30 bg-[#10B981]/5 text-[#047857]"
                }`}
              >
                {simCount === 0 && "IDLE — Ready to meter incoming OpenAI calls"}
                {simCount > 0 && simCount < 7 && `200 OK — Call #${simCount}/6 allowed (${simCount * 142} tokens metered)`}
                {simCount >= 7 && "429 LOOP_DETECTED — Sliding window (6 / 20s) tripped. Runaway agent stopped."}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Band 3: Polygonal Dark Bento Band with Mouse-Reactive SpotlightCards & Parallax */}
      <section
        id="architecture"
        className="poly-section-top-left -mt-10 bg-[#111214] pb-24 pt-24 text-[#EDEDED]"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-medium tracking-tight text-[#EDEDED] sm:text-4xl">
              Engineered before the invoice hits
            </h2>
            <p className="mt-3 text-sm text-[#A1A1A6] sm:text-base">
              Four runtime guardrails working together in one lightweight proxy.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-12">
            <motion.div style={{ y: bentoLeftY }} className="md:col-span-7">
              <SpotlightCard theme="dark" spotlightColor="rgba(16, 185, 129, 0.22)" className="h-full p-6">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#EDEDED]">
                  <Activity className="h-4 w-4 text-[#10B981]" />
                  <span>Atomic Redis Lua Dual Caps</span>
                </div>
                <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-[#A1A1A6]">
                  Every virtual key reserves worst-case tokens atomically in Redis before touching OpenAI, reconciling actual SSE usage mid-stream even if the client disconnects.
                </p>
                <div className="mt-6 flex flex-wrap gap-4 border-t border-white/10 pt-4 font-mono-tabular text-xs text-[#A1A1A6]">
                  <span>0 overspend races</span>
                  <span>Daily + Monthly caps</span>
                  <span>Instant revocation</span>
                </div>
              </SpotlightCard>
            </motion.div>

            <motion.div style={{ y: bentoRightY }} className="md:col-span-5">
              <SpotlightCard theme="dark" spotlightColor="rgba(16, 185, 129, 0.22)" className="h-full p-6">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#EDEDED]">
                  <Cpu className="h-4 w-4 text-[#10B981]" />
                  <span>Two-Tier Semantic Cache</span>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1A6]">
                  Exact Valkey hashes plus CPU-only ONNX embeddings (<code className="font-mono-tabular text-[#EDEDED]">bge-small</code>) partitioned in <code className="font-mono-tabular text-[#EDEDED]">pgvector</code> serve repeat prompts in &lt;20 ms at $0.00.
                </p>
              </SpotlightCard>
            </motion.div>

            <div className="md:col-span-5">
              <SpotlightCard theme="dark" spotlightColor="rgba(16, 185, 129, 0.22)" className="h-full p-6">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#EDEDED]">
                  <Layers className="h-4 w-4 text-[#10B981]" />
                  <span>Circuit-Breaker Failover</span>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1A6]">
                  Trips automatically on upstream 429/5xx spikes and routes cleanly to your backup Gemini, Groq, or Ollama target.
                </p>
              </SpotlightCard>
            </div>

            <div className="md:col-span-7">
              <SpotlightCard theme="dark" spotlightColor="rgba(6, 182, 212, 0.22)" className="h-full p-6">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#EDEDED]">
                  <Sparkles className="h-4 w-4 text-[#06B6D4]" />
                  <span>Hybrid RAG Spike Assistant</span>
                </div>
                <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-[#A1A1A6]">
                  Correlates deploy PR notes with anomaly telemetry via tenant-isolated pgvector + BM25 hybrid retrieval—every root-cause claim carries a verifiable verbatim quote.
                </p>
              </SpotlightCard>
            </div>
          </div>
        </div>
      </section>

      {/* Band 4: Polygonal Light Trust & Custody Section */}
      <section
        id="security"
        className="poly-section-top-right -mt-10 bg-white pb-24 pt-24 text-[#171717]"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-medium tracking-tight sm:text-4xl">
              Zero-trust key custody from day one
            </h2>
            <p className="mt-3 text-sm text-[#525252] sm:text-base">
              Pick the exact level of control your security team requires. Never lose sleep over master credentials.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
            {[
              {
                icon: KeyRound,
                title: "Zero-Custody Pass-Through",
                desc: "Brim never stores your provider key. Forward upstream secrets per-call in RAM only.",
                bullets: ["Zero database secret storage", "Works with existing sk-... keys", "Drop-in header support"],
              },
              {
                icon: Lock,
                title: "Envelope Vault (RSA-OAEP)",
                desc: "Control plane wraps keys using a public KEK; only the proxy container unwraps inside ephemeral RAM.",
                bullets: ["Powers revocable brm_vk_ keys", "Per-tenant AES-GCM AAD binding", "Never returned by any GET API"],
              },
              {
                icon: ShieldAlert,
                title: "Self-Hosted BYOC Proxy",
                desc: "Deploy the stateless Brim proxy image inside your private VPC—prompts never touch Brim cloud.",
                bullets: ["Private VPC container", "Anonymous telemetry rollups", "Local Redis + Postgres support"],
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="poly-chamfer border border-black/10 bg-[#FAFAFA] p-6">
                  <Icon className="h-5 w-5 stroke-[1.5] text-[#10B981]" />
                  <h3 className="mt-4 text-base font-medium text-[#171717]">{item.title}</h3>
                  <p className="mt-2 text-sm text-[#525252]">{item.desc}</p>
                  <ul className="mt-4 space-y-2 border-t border-black/10 pt-4 text-xs text-[#525252]">
                    {item.bullets.map((b) => (
                      <li key={b} className="flex items-center gap-2">
                        <Check className="h-3.5 w-3.5 text-[#10B981]" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Band 5: Polygonal Dark Pricing Section */}
      <section
        id="pricing"
        className="poly-section-top-left -mt-10 bg-[#0F1012] pb-24 pt-24 text-[#EDEDED]"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-3xl font-medium tracking-tight sm:text-4xl">Predictable pricing</h2>
              <p className="mt-2 text-sm text-[#A1A1A6]">Start free locally or on cloud. Upgrade as volume scales.</p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#19191B] p-1 text-xs">
              <button
                type="button"
                onClick={() => setAnnual(false)}
                className={`rounded-md px-3 py-1.5 font-medium ${!annual ? "bg-[#232325] text-white" : "text-[#A1A1A6]"}`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setAnnual(true)}
                className={`rounded-md px-3 py-1.5 font-medium ${annual ? "bg-[#10B981] text-[#0E0F11]" : "text-[#A1A1A6]"}`}
              >
                Annual (Save 20%)
              </button>
            </div>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[
              {
                name: "Starter",
                price: "$0",
                period: "forever",
                features: ["100k metered requests / mo", "Zero-Custody & Vault keys", "Loop Breaker + Daily caps", "Local Docker Compose"],
                cta: "Start free",
                featured: false,
              },
              {
                name: "Growth",
                price: annual ? "$39" : "$49",
                period: "/ month",
                features: ["10M metered requests / mo", "Two-tier semantic cache", "5 team seats + RBAC", "RAG Spike Assistant + CI Gate"],
                cta: "Start 14-day trial",
                featured: true,
              },
              {
                name: "Enterprise",
                price: "Custom",
                period: "dedicated SLA",
                features: ["Unlimited proxy volume", "Self-hosted BYOC VPC", "Custom OIDC / SAML SSO", "Dedicated telemetry cluster"],
                cta: "Contact sales",
                featured: false,
              },
            ].map((plan) => (
              <TiltedCard key={plan.name} rotateAmplitude={6} scaleOnHover={1.02} glare={0.18} radius={16}>
                <div
                  className={`flex h-full flex-col justify-between rounded-2xl border p-6 ${
                    plan.featured
                      ? "border-[#10B981]/60 bg-[#161A19]"
                      : "border-white/10 bg-[#16171A]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-medium text-[#EDEDED]">{plan.name}</h3>
                      {plan.featured && (
                        <span className="font-mono-tabular text-xs text-[#10B981]">Recommended</span>
                      )}
                    </div>
                    <div className="mt-4 flex items-baseline gap-2">
                      <span className="font-mono-tabular text-4xl font-medium text-white">{plan.price}</span>
                      <span className="text-xs text-[#A1A1A6]">{plan.period}</span>
                    </div>
                    <ul className="mt-6 space-y-2.5 text-sm text-[#A1A1A6]">
                      {plan.features.map((f) => (
                        <li key={f} className="flex items-center gap-2">
                          <Check className="h-4 w-4 shrink-0 text-[#10B981]" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Link
                    href="/signup"
                    className={`mt-8 inline-flex h-10 w-full items-center justify-center rounded-lg text-sm font-medium transition-colors ${
                      plan.featured
                        ? "bg-[#10B981] text-[#0E0F11] hover:bg-[#10B981]/90"
                        : "border border-white/15 bg-white/[0.04] text-[#EDEDED] hover:bg-white/[0.08]"
                    }`}
                  >
                    {plan.cta}
                  </Link>
                </div>
              </TiltedCard>
            ))}
          </div>
        </div>
      </section>

      {/* Band 6: Polygonal Light FAQ + Footer */}
      <section
        id="faq"
        className="poly-section-top-right -mt-10 bg-[#FAFAFA] pb-16 pt-24 text-[#171717]"
      >
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h2 className="text-3xl font-medium tracking-tight sm:text-4xl">Frequently asked questions</h2>
          <div className="mt-8 divide-y divide-black/10 border-y border-black/10">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 text-left text-sm font-medium text-[#171717] sm:text-base"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#525252] transition-transform ${isOpen ? "rotate-180" : ""}`}
                    />
                  </button>
                  {isOpen && <p className="mt-2.5 text-sm leading-relaxed text-[#525252]">{item.a}</p>}
                </div>
              );
            })}
          </div>
        </div>

        <footer className="mx-auto mt-20 max-w-7xl border-t border-black/10 px-4 pt-10 sm:px-6">
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            <div className="col-span-2 sm:col-span-1">
              <BrimLogo />
              <p className="mt-2 text-xs text-[#525252]">Never spill past your limit.</p>
            </div>
            <div>
              <p className="text-xs font-medium text-[#171717]">Product</p>
              <ul className="mt-3 space-y-2 text-xs text-[#525252]">
                <li><a href="#playground">Playground</a></li>
                <li><a href="#pricing">Pricing</a></li>
                <li><Link href="/docs">Docs</Link></li>
              </ul>
            </div>
            <div>
              <p className="text-xs font-medium text-[#171717]">Trust</p>
              <ul className="mt-3 space-y-2 text-xs text-[#525252]">
                <li><Link href="/security">Security</Link></li>
                <li><Link href="/status">Status</Link></li>
              </ul>
            </div>
            <div>
              <p className="text-xs font-medium text-[#171717]">Workspace</p>
              <ul className="mt-3 space-y-2 text-xs text-[#525252]">
                <li><Link href="/login">Log in</Link></li>
                <li><Link href="/signup">Start free</Link></li>
                <li><Link href="/app">Dashboard</Link></li>
              </ul>
            </div>
          </div>
        </footer>
      </section>
    </div>
  );
}
