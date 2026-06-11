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
              <div
                key={vk.id}
                className="rounded-xl border border-black/10 bg-[#FAFAFA] p-4 transition-colors hover:border-[#10B981]/30 dark:border-white/10 dark:bg-[#0E1013]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#171717] dark:text-[#EDEDED]">{vk.name}</span>
                    {!compact && (
                      <code className="rounded bg-black/5 px-1.5 py-0.5 font-mono-tabular text-[11px] text-[#525252] dark:bg-white/10 dark:text-[#A1A1A6]">
                        {vk.key_prefix}…
                      </code>
                    )}
                    {vk.is_revoked ? (
                      <span className="rounded bg-[#EF4444]/15 px-2 py-0.5 text-[11px] font-medium text-[#EF4444]">
                        Revoked
                      </span>
                    ) : (
                      <span className="rounded bg-[#10B981]/15 px-2 py-0.5 text-[11px] font-medium text-[#10B981]">
                        Active
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular text-xs font-medium text-[#171717] dark:text-[#EDEDED]">
                      {formatMicrocentsUsd(spentMicro)} / {formatMicrocentsUsd(vk.daily_cap_microcents)}
                    </span>

                    {!compact && (
                      <div className="flex items-center gap-1">
                        {onEdit && (
                          <button
                            type="button"
                            aria-label={`Edit ${vk.name}`}
                            onClick={() => (isEditing ? setEditingId(null) : startEdit(vk))}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-black/10 px-2 text-[11px] text-[#525252] transition-colors hover:border-[#10B981] hover:text-[#10B981] dark:border-white/10 dark:text-[#A1A1A6]"
                          >
                            <Pencil className="h-3 w-3" /> Edit
                          </button>
                        )}
                        {onRotate && (
                          <button
                            type="button"
                            aria-label={`Rotate ${vk.name}`}
                            onClick={() => void onRotate(vk.id)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-black/10 px-2 text-[11px] text-[#525252] transition-colors hover:border-[#06B6D4] hover:text-[#06B6D4] dark:border-white/10 dark:text-[#A1A1A6]"
                          >
                            <RefreshCw className="h-3 w-3" /> Rotate
                          </button>
                        )}
                        {onRevoke && (
                          <button
                            type="button"
                            onClick={() => onRevoke(vk.id, !vk.is_revoked)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-black/10 px-2 text-[11px] text-[#525252] transition-colors hover:border-[#F59E0B] hover:text-[#F59E0B] dark:border-white/10 dark:text-[#A1A1A6]"
                          >
                            {vk.is_revoked ? <RotateCcw className="h-3 w-3" /> : <ShieldOff className="h-3 w-3" />}
                            {vk.is_revoked ? "Reactivate" : "Revoke"}
                          </button>
                        )}
                        {onDelete && (
                          <button
                            type="button"
                            aria-label={`Delete ${vk.name}`}
                            onClick={() => void onDelete(vk.id)}
                            className="inline-flex h-7 items-center justify-center rounded-md border border-black/10 px-2 text-[11px] text-[#737373] transition-colors hover:border-[#EF4444] hover:text-[#EF4444] dark:border-white/10"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.max(pct, 3)}%` }}
                    transition={{ duration: 0.5, ease: "easeOut" }}
                    className={`h-full rounded-full ${barColor}`}
                  />
                </div>

                {!compact && (
                  <div className="mt-2.5 flex flex-wrap gap-3 text-[11px] text-[#737373] dark:text-[#85858B]">
                    <span className="font-mono-tabular">
                      Monthly cap: {formatMicrocentsUsd(vk.monthly_cap_microcents)}
                    </span>
                    <span className="font-mono-tabular">
                      Loop Breaker: {vk.loop_max_repeats} calls / {vk.loop_window_seconds}s
                    </span>
                    <span>Cache: {vk.semantic_cache_enabled ? "On" : "Off"}</span>
                  </div>
                )}

                {isEditing && (
                  <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-black/10 pt-3 dark:border-white/10 sm:grid-cols-4">
                    <div>
                      <label className="block text-[10px] font-medium text-[#737373]">Key Name</label>
                      <input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="mt-1 h-8 w-full rounded border border-black/15 bg-white px-2 text-xs outline-none focus:border-[#10B981] dark:border-white/15 dark:bg-[#14161A]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-[#737373]">Daily Cap (USD)</label>
                      <input
                        type="number"
                        value={editDailyUsd}
                        onChange={(e) => setEditDailyUsd(e.target.value)}
                        className="mt-1 h-8 w-full rounded border border-black/15 bg-white px-2 font-mono-tabular text-xs outline-none focus:border-[#10B981] dark:border-white/15 dark:bg-[#14161A]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-[#737373]">Monthly Cap (USD)</label>
                      <input
                        type="number"
                        value={editMonthlyUsd}
                        onChange={(e) => setEditMonthlyUsd(e.target.value)}
                        className="mt-1 h-8 w-full rounded border border-black/15 bg-white px-2 font-mono-tabular text-xs outline-none focus:border-[#10B981] dark:border-white/15 dark:bg-[#14161A]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-[#737373]">Max Repeats</label>
                      <input
                        type="number"
                        value={editLoopMax}
                        onChange={(e) => setEditLoopMax(e.target.value)}
                        className="mt-1 h-8 w-full rounded border border-black/15 bg-white px-2 font-mono-tabular text-xs outline-none focus:border-[#10B981] dark:border-white/15 dark:bg-[#14161A]"
                      />
                    </div>
                    <div className="col-span-2 flex justify-end gap-2 sm:col-span-4">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-md px-3 py-1 text-xs text-[#737373] hover:text-current"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void saveEdit(vk.id)}
                        className="rounded-md bg-[#10B981] px-3 py-1 text-xs font-semibold text-[#0B0C0E] hover:bg-[#34D399]"
                      >
                        Save Changes
                      </button>
                    </div>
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
