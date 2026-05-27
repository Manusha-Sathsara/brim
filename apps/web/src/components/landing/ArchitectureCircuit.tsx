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

        <div className="flex flex-wrap gap-2">
          {SCENARIOS.map((item) => {
            const active = item.id === selected;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelected(item.id)}
                className={`relative rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                  active
                    ? "text-[#0B0C0E] shadow-md"
                    : "border border-white/12 bg-white/[0.03] text-[#A1A1A6] hover:border-white/25 hover:text-white"
                }`}
                style={active ? { backgroundColor: item.color } : undefined}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Circuit Nodes + Live Animated Traces */}
      <div className="relative mt-7 grid grid-cols-1 gap-4 md:grid-cols-5">
        {NODES.map((node, idx) => {
          const Icon = node.icon;
          const isInPath = scenario.activeNodes.includes(idx);
          const posInPath = scenario.activeNodes.indexOf(idx);
          const isLit = isInPath && pulseStep >= posInPath;

          return (
            <div key={node.title} className="relative flex flex-col items-center">
              {/* Connector beam to next node on desktop */}
              {idx < NODES.length - 1 && (
                <div className="pointer-events-none absolute left-[calc(50%+34px)] top-7 hidden h-0.5 w-[calc(100%-68px)] bg-white/10 md:block">
                  {scenario.activeNodes.includes(idx + 1) && (
                    <motion.div
                      key={`${selected}-${idx}`}
                      className="h-full rounded-full"
                      style={{ backgroundColor: scenario.color }}
                      initial={{ width: "0%" }}
                      animate={{ width: pulseStep > posInPath ? "100%" : "0%" }}
                      transition={{ duration: 0.35 }}
                    />
                  )}
                </div>
              )}

              <motion.div
                animate={{
                  scale: isLit ? 1.04 : 1,
                  borderColor: isLit ? scenario.color : "rgba(255,255,255,0.1)",
                }}
                transition={{ duration: 0.25 }}
                className="relative z-10 flex w-full flex-col items-center rounded-xl border bg-[#17191E] p-4 text-center"
                style={{
                  boxShadow: isLit ? `0 0 24px ${scenario.color}33` : "none",
                  opacity: isInPath ? 1 : 0.38,
                }}
              >
                <div
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-black/40"
                  style={{ color: isLit ? scenario.color : "#85858B" }}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <p className="mt-2.5 text-sm font-semibold text-white">{node.title}</p>
                <p className="mt-0.5 text-[11px] text-[#A1A1A6]">{node.sub}</p>
              </motion.div>
            </div>
          );
        })}
      </div>

      {/* Live Scenario Telemetry Output Bar */}
      <div className="mt-6 flex flex-col justify-between gap-4 rounded-xl border border-white/10 bg-[#0B0C0E] p-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="rounded px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[#0B0C0E]"
              style={{ backgroundColor: scenario.color }}
            >
              {scenario.badge}
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono-tabular text-xs text-white">
              <CheckCircle2 className="h-3.5 w-3.5" style={{ color: scenario.color }} />
              {scenario.outcome}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-[#A1A1A6]">{scenario.summary}</p>
        </div>

        <div className="flex shrink-0 items-center gap-4 border-t border-white/10 pt-3 font-mono-tabular text-xs sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
          <div>
            <span className="block text-[10px] text-[#85858B]">SPEED</span>
            <span className="text-white">{scenario.latency}</span>
          </div>
          <div>
            <span className="block text-[10px] text-[#85858B]">IMPACT</span>
            <span style={{ color: scenario.color }}>{scenario.cost}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
