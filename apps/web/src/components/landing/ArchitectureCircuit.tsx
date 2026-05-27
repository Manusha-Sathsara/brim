"use client";

import { useEffect, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Cpu, ShieldCheck, Zap } from "lucide-react";
import { motion } from "motion/react";

type ScenarioId = "normal" | "loop" | "cache" | "failover";

interface ScenarioConfig {
  id: ScenarioId;
  label: string;
  badge: string;
  color: string;
  summary: string;
  latency: string;
  cost: string;
  activeNodes: number[];
  outcome: string;
}

const SCENARIOS: ScenarioConfig[] = [
  {
    id: "normal",
    label: "Normal AI Call",
    badge: "ALLOWED",
    color: "#10B981",
    summary: "Brim reserves worst-case budget in 2 ms, forwards the prompt, and reconciles exact token spend as words stream back.",
    latency: "4 ms overhead",
    cost: "$0.014 billed",
    activeNodes: [0, 1, 2, 3, 4],
    outcome: "200 OK -> Exact cents settled",
  },
  {
    id: "loop",
    label: "Runaway Loop",
    badge: "BLOCKED 429",
    color: "#EF4444",
    summary: "An agent repeats the same tool call inside a 20-second window. Brim cuts the circuit instantly before money burns.",
    latency: "1.8 ms block",
    cost: "$42.10 saved",
    activeNodes: [0, 1, 2],
    outcome: "429 LOOP_DETECTED -> Upstream never hit",
  },
  {
    id: "cache",
    label: "Repeat Question",
    badge: "CACHE HIT",
    color: "#06B6D4",
    summary: "Similar prompt matches your workspace's private memory layer. Served straight from Brim with zero AI provider fee.",
    latency: "14 ms response",
    cost: "$0.00 spent",
    activeNodes: [0, 1, 3],
    outcome: "200 CACHE_HIT -> Instant zero-cost answer",
  },
  {
    id: "failover",
    label: "Provider Down",
    badge: "REROUTED",
    color: "#F59E0B",
    summary: "Primary model throws 503 errors. Brim flips traffic onto your backup Gemini or self-hosted model automatically.",
    latency: "Automatic failover",
    cost: "100% uptime",
    activeNodes: [0, 1, 2, 3, 4],
    outcome: "200 OK via Backup Provider",
  },
];

const NODES = [
  { title: "Your App", sub: "1-line SDK URL", icon: Cpu },
  { title: "Brim Edge", sub: "Auth & PII scrub", icon: ShieldCheck },
  { title: "Spend Lock", sub: "Budget & loop check", icon: AlertTriangle },
  { title: "Smart Cache", sub: "Instant memory", icon: Zap },
  { title: "AI Provider", sub: "OpenAI / Backup", icon: Activity },
];

export function ArchitectureCircuit() {
  const [selected, setSelected] = useState<ScenarioId>("normal");
  const [pulseStep, setPulseStep] = useState(0);

  const scenario = SCENARIOS.find((s) => s.id === selected) ?? SCENARIOS[0];

  useEffect(() => {
    setPulseStep(0);
    const id = window.setInterval(() => {
      setPulseStep((prev) => (prev + 1) % (scenario.activeNodes.length + 1));
    }, 650);
    return () => window.clearInterval(id);
  }, [selected, scenario.activeNodes.length]);

  return (
    <div className="mt-10 rounded-2xl border border-white/10 bg-[#121417] p-5 shadow-2xl sm:p-7">
      <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-center">
        <div>
          <span className="font-mono-tabular text-[11px] uppercase tracking-widest text-[#10B981]">
            Interactive Request Simulator
          </span>
          <h3 className="mt-1 text-lg font-semibold text-white">
            Click a scenario to trace how Brim protects every API call
          </h3>
        </div>

