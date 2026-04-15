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
import SpotlightCard from "@/components/SpotlightCard";
import { ThemeToggle } from "@/components/ThemeToggle";
import TiltedCard from "@/components/TiltedCard";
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
