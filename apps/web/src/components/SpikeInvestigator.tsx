"use client";

import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { indexRagContext, investigateSpike, RagInvestigationResult } from "@/lib/brimApi";

interface SpikeInvestigatorProps {
  token?: string | null;
}

const SAMPLE_QUESTIONS = [
  "Why did coding-agent trigger loop alerts after deploy sha:a81f2?",
  "Which deployment increased retry traffic?",
  "What happened on session_id=s_981?",
];

export function SpikeInvestigator({ token }: SpikeInvestigatorProps) {
  const [sourceRef, setSourceRef] = useState("PR #118");
  const [incidentContent, setIncidentContent] = useState("");
  const [indexedStatus, setIndexedStatus] = useState<string>("");
  const [question, setQuestion] = useState("Why did coding-agent trigger loop alerts at 03:14 UTC?");
  const [result, setResult] = useState<RagInvestigationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadSampleIncident = () => {
    setSourceRef("PR #118");
    setIncidentContent(
      "Deploy sha:a81f2 updated coding-agent retry_max from 2 to 50 on gpt-4o, causing session_id=s_981 to loop cleanly until Brim blocked call #7.",
    );
    setQuestion("Why did coding-agent trigger loop alerts after deploy sha:a81f2?");
  };

  const handleIndex = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incidentContent.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await indexRagContext(token, {
        source_type: "PR_DEPLOY",
        source_ref: sourceRef.trim() || "deploy-note",
        content: incidentContent.trim(),
      });
      setIndexedStatus(`Indexed ${res.source_ref} (${res.chunk_id.slice(0, 8)})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save note");
    } finally {
      setBusy(false);
    }
  };

  const handleInvestigate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await investigateSpike(token, question.trim());
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Investigation failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-6 rounded-2xl border border-black/10 bg-white/90 p-6 backdrop-blur-sm dark:border-white/10 dark:bg-[#16181D]/90">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/10 pb-4 dark:border-white/10">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-[#171717] dark:text-white">
            <Sparkles className="h-4 w-4 text-[#06B6D4]" />
            Why Did My AI Bill Spike?
          </h2>
          <p className="mt-1 text-xs text-[#525252] dark:text-[#A1A1A6]">
            Step 1: Add a PR, deploy note, or error snippet. Step 2: Ask in plain English—every answer quotes exact saved evidence.
          </p>
        </div>
        <button
          type="button"
          onClick={loadSampleIncident}
          className="rounded-lg border border-[#06B6D4]/40 bg-[#06B6D4]/10 px-3 py-1.5 text-xs font-medium text-[#0891B2] transition-colors hover:bg-[#06B6D4]/20 dark:text-[#22D3EE]"
        >
          Load Sample Incident
        </button>
      </div>

      <form onSubmit={handleIndex} className="space-y-3 border-b border-black/10 pb-5 dark:border-white/10">
        <span className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[#10B981]">
          Step 1 · Save Deploy or Incident Note
        </span>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="rag-source-ref" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
              Spike Source Ref
            </label>
            <input
              id="rag-source-ref"
              value={sourceRef}
              onChange={(e) => setSourceRef(e.target.value)}
              placeholder="PR #118 or Release v2.4"
              className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 font-mono-tabular text-xs text-[#171717] focus:border-[#10B981] focus:outline-none dark:border-white/10 dark:bg-[#0E1013] dark:text-[#EDEDED]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="rag-incident-context" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
              Incident Context
            </label>
            <input
              id="rag-incident-context"
              value={incidentContent}
              onChange={(e) => setIncidentContent(e.target.value)}
              placeholder="e.g. Deploy sha:a81f2 increased retry_max from 2 to 50"
              className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 text-xs text-[#171717] focus:border-[#10B981] focus:outline-none dark:border-white/10 dark:bg-[#0E1013] dark:text-[#EDEDED]"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="submit"
            disabled={busy || !incidentContent.trim()}
            className="rounded-lg border border-black/15 bg-black/[0.04] px-3.5 py-1.5 text-xs font-semibold text-[#171717] transition-colors hover:border-[#10B981] disabled:opacity-40 dark:border-white/15 dark:bg-white/[0.06] dark:text-[#EDEDED]"
          >
            Index Context
          </button>
          {indexedStatus && (
            <span data-testid="rag-indexed-status" className="font-mono-tabular text-xs text-[#10B981]">
              {indexedStatus}
            </span>
          )}
        </div>
      </form>

      <form onSubmit={handleInvestigate} className="space-y-3">
        <span className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[#06B6D4]">
          Step 2 · Ask About the Spike
        </span>
        <div>
          <label htmlFor="rag-question" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
            Ask RAG Spike Assistant
          </label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <input
              id="rag-question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="h-10 flex-1 rounded-lg border border-black/10 bg-[#FAFAFA] px-3 text-xs text-[#171717] focus:border-[#10B981] focus:outline-none dark:border-white/10 dark:bg-[#0E1013] dark:text-[#EDEDED]"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#10B981] px-4 text-xs font-semibold text-[#0B0C0E] transition-all hover:bg-[#34D399] disabled:opacity-40"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Investigate Spike
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SAMPLE_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setQuestion(q)}
              className="rounded-md border border-black/10 bg-[#FAFAFA] px-2.5 py-1 text-[11px] text-[#525252] transition-colors hover:border-[#06B6D4] hover:text-[#171717] dark:border-white/10 dark:bg-[#0E1013] dark:text-[#A1A1A6] dark:hover:text-white"
            >
              {q}
            </button>
          ))}
        </div>
      </form>

      {error && <p className="text-xs text-[#EF4444]">{error}</p>}

      {result && (
        <div
          data-testid="rag-answer-card"
          className="rounded-xl border border-[#10B981]/30 bg-[#FAFAFA] p-4 dark:bg-[#0E1013]"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span
              className={`rounded px-2 py-0.5 font-mono-tabular text-[10px] font-semibold uppercase ${
                result.status === "VERIFIED"
                  ? "bg-[#10B981]/15 text-[#059669] dark:text-[#34D399]"
                  : "bg-[#F59E0B]/15 text-[#D97706] dark:text-[#FBBF24]"
              }`}
            >
              {result.status === "VERIFIED" ? "Verified From Saved Evidence" : "Insufficient Telemetry"}
            </span>
          </div>
          <p className="text-sm leading-relaxed text-[#171717] dark:text-[#EDEDED]">{result.answer}</p>
          <div data-testid="rag-citations" className="mt-3 flex flex-wrap gap-2">
            {result.citations.map((c) => (
              <span
                key={c.chunk_id}
                className="rounded border border-[#06B6D4]/30 bg-[#06B6D4]/10 px-2.5 py-1 font-mono-tabular text-[11px] text-[#0891B2] dark:text-[#22D3EE]"
              >
                {c.source_ref ? `${c.source_ref} · ` : ""}
                {c.chunk_id.slice(0, 8)} · &ldquo;{c.quote}&rdquo;
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
