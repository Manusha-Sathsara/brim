"use client";

import { useState } from "react";
import { Pencil, RefreshCw, RotateCcw, ShieldOff, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { formatMicrocentsUsd, UsageEventItem, UsageSummaryRow, VirtualKeySummary } from "@/lib/brimApi";

interface BrimMeterProps {
  virtualKeys: VirtualKeySummary[];
  events: UsageEventItem[];
  summary: UsageSummaryRow[];
  onRevoke?: (vkId: string, nextRevoked?: boolean) => void;
  onEdit?: (vkId: string, patch: { name: string; daily_cap_microcents: number; monthly_cap_microcents: number; loop_max_repeats: number }) => Promise<void>;
  onRotate?: (vkId: string) => Promise<void>;
  onDelete?: (vkId: string) => Promise<void>;
  compact?: boolean;
}

export function BrimMeter({
  virtualKeys,
  events,
  summary,
  onRevoke,
  onEdit,
  onRotate,
  onDelete,
  compact = false,
}: BrimMeterProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDailyUsd, setEditDailyUsd] = useState("");
  const [editMonthlyUsd, setEditMonthlyUsd] = useState("");
  const [editLoopMax, setEditLoopMax] = useState("");

  const startEdit = (vk: VirtualKeySummary) => {
    setEditingId(vk.id);
    setEditName(vk.name);
    setEditDailyUsd(String((vk.daily_cap_microcents / 100_000_000).toFixed(0)));
    setEditMonthlyUsd(String((vk.monthly_cap_microcents / 100_000_000).toFixed(0)));
    setEditLoopMax(String(vk.loop_max_repeats));
  };

  const saveEdit = async (vkId: string) => {
    if (!onEdit) return;
    await onEdit(vkId, {
      name: editName.trim(),
      daily_cap_microcents: Math.round(Number(editDailyUsd || "50") * 100_000_000),
      monthly_cap_microcents: Math.round(Number(editMonthlyUsd || "1000") * 100_000_000),
      loop_max_repeats: Number(editLoopMax || "6"),
    });
    setEditingId(null);
  };

  return (
    <section
      data-testid="brim-meter-list"
      className="rounded-2xl border border-black/10 bg-white/90 p-5 backdrop-blur-sm transition-shadow hover:shadow-sm dark:border-white/10 dark:bg-[#16181D]/90"
    >
      <div className="flex items-center justify-between border-b border-black/10 pb-3 dark:border-white/10">
        <div>
          <h2 className="text-sm font-semibold text-[#171717] dark:text-[#EDEDED]">
            {compact ? "Active Brim Meters" : "Brim Meter — Virtual Key Caps"}
          </h2>
          {!compact && (
            <p className="text-xs text-[#525252] dark:text-[#A1A1A6]">
              Atomic budget limits (amber at 80%, crimson hard stop at 100%)
            </p>
          )}
        </div>
        <span className="rounded-md bg-black/5 px-2 py-0.5 font-mono-tabular text-xs text-[#737373] dark:bg-white/5 dark:text-[#85858B]">
          {virtualKeys.length} {virtualKeys.length === 1 ? "key" : "keys"}
        </span>
      </div>

      {virtualKeys.length === 0 ? (
        <p className="mt-4 text-xs text-[#525252] dark:text-[#A1A1A6]">
          No virtual keys minted yet.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {virtualKeys.map((vk) => {
            const rollup = summary.find((row) => row.group === vk.id);
            const spentMicro = rollup
              ? rollup.total_cost_microcents
              : events
                  .filter((ev) => ev.virtual_key_id === vk.id)
                  .reduce((acc, ev) => acc + (ev.cost_microcents || 0), 0);
            const pct =
              vk.daily_cap_microcents > 0
                ? Math.min(100, Math.round((spentMicro / vk.daily_cap_microcents) * 100))
                : 0;

            const barColor =
              vk.is_revoked || pct >= 100
                ? "bg-[#EF4444]"
                : pct >= 80
                  ? "bg-[#F59E0B]"
                  : "bg-[#10B981]";

            const isEditing = editingId === vk.id;

            return (
              <div key={vk.id} className="rounded-lg border border-black/10 bg-[#FAFAFA] p-3.5 dark:border-white/10 dark:bg-[#141415]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-[#171717] dark:text-[#EDEDED]">{vk.name}</span>
                    {!compact && (
                      <code className="rounded bg-black/5 px-1.5 py-0.5 font-mono-tabular text-[11px] text-[#525252] dark:bg-white/10 dark:text-[#A1A1A6]">
                        {vk.key_prefix}…
                      </code>
                    )}
                    {vk.is_revoked && (
                      <span className="rounded bg-[#EF4444]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#EF4444]">
                        Revoked
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-tabular text-xs text-[#171717] dark:text-[#EDEDED]">
                      {formatMicrocentsUsd(spentMicro)} / {formatMicrocentsUsd(vk.daily_cap_microcents)}
                    </span>
                    {!compact && !vk.is_revoked && onRevoke && (
                      <button
                        type="button"
                        onClick={() => onRevoke(vk.id)}
                        className="rounded-md border border-black/10 px-2 py-1 text-xs text-[#525252] hover:border-[#EF4444] hover:text-[#EF4444] dark:border-white/10 dark:text-[#A1A1A6]"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                  <div className={`h-full transition-colors ${barColor}`} style={{ width: `${Math.max(pct, 3)}%` }} />
                </div>

                {!compact && (
                  <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-[#737373] dark:text-[#85858B]">
                    <span className="font-mono-tabular">
                      Loop Breaker: {vk.loop_max_repeats} calls / {vk.loop_window_seconds}s
                    </span>
                    <span>Semantic Cache: {vk.semantic_cache_enabled ? "On" : "Off"}</span>
                    <span>Fail-Open: {vk.fail_open_recommended ? "On" : "Off"}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
