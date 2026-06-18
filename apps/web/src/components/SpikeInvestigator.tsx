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
      setError(err instanceof Error ? err.message : "Failed to index context");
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
    <section className="rounded-xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#19191B]">
      <div className="border-b border-black/10 pb-3 dark:border-white/10">
        <h2 className="text-sm font-medium text-[#171717] dark:text-[#EDEDED]">Investigate Cost Spike</h2>
        <p className="mt-0.5 text-xs text-[#525252] dark:text-[#A1A1A6]">
          Searches indexed deploy notes and anomaly summaries with verbatim citations
        </p>
      </div>

      <form onSubmit={handleIndex} className="mt-4 space-y-2.5 border-b border-black/10 pb-4 dark:border-white/10">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div>
            <label htmlFor="rag-source-ref" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
              Spike Source Ref
            </label>
            <input
              id="rag-source-ref"
              value={sourceRef}
              onChange={(e) => setSourceRef(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 font-mono-tabular text-xs text-[#171717] focus:border-[#10B981] focus:outline-none dark:border-white/10 dark:bg-[#141415] dark:text-[#EDEDED]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="rag-incident-context" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
              Incident Context
            </label>
            <input
              id="rag-incident-context"
              value={incidentContent}
              onChange={(e) => setIncidentContent(e.target.value)}
              placeholder="Deploy sha:a81f2 increased retry_max from 2 to 50"
              className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 text-xs text-[#171717] focus:border-[#10B981] focus:outline-none dark:border-white/10 dark:bg-[#141415] dark:text-[#EDEDED]"
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <button
            type="submit"
            disabled={busy || !incidentContent.trim()}
            className="rounded-lg border border-black/10 bg-[#F4F4F5] px-3 py-1.5 text-xs font-medium text-[#171717] hover:border-[#10B981] disabled:opacity-40 dark:border-white/10 dark:bg-[#232325] dark:text-[#EDEDED]"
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

      <form onSubmit={handleInvestigate} className="mt-4 space-y-2.5">
        <label htmlFor="rag-question" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
          Ask RAG Spike Assistant
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="rag-question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="h-9 flex-1 rounded-lg border border-black/10 bg-[#FAFAFA] px-3 text-xs text-[#171717] focus:border-[#10B981] focus:outline-none dark:border-white/10 dark:bg-[#141415] dark:text-[#EDEDED]"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#171717] px-4 text-xs font-medium text-white hover:bg-black disabled:opacity-40 dark:bg-[#EDEDED] dark:text-[#0E0F11] dark:hover:bg-white"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Investigate Spike
          </button>
        </div>
      </form>

      {error && <p className="mt-3 text-xs text-[#EF4444]">{error}</p>}

      {result && (
        <div
          data-testid="rag-answer-card"
          className="mt-4 rounded-lg border border-black/10 bg-[#FAFAFA] p-4 dark:border-white/10 dark:bg-[#141415]"
        >
          <p className="text-xs leading-relaxed text-[#171717] dark:text-[#EDEDED]">{result.answer}</p>
          <div data-testid="rag-citations" className="mt-3 flex flex-wrap gap-2">
            {result.citations.map((c) => (
              <span
                key={c.chunk_id}
                className="rounded border border-[#06B6D4]/30 bg-[#06B6D4]/10 px-2 py-0.5 font-mono-tabular text-[11px] text-[#0891B2] dark:text-[#06B6D4]"
              >
                {c.source_ref ? `${c.source_ref} · ` : ""}{c.chunk_id.slice(0, 8)} · {c.quote}
              </span>
            ))}
          </div>
          <p className="mt-2 font-mono-tabular text-[11px] text-[#737373] dark:text-[#85858B]">
            {result.status === "VERIFIED"
              ? `Verified ${result.citations.length} verbatim citation${result.citations.length === 1 ? "" : "s"}`
              : "Insufficient verified telemetry for this query window"}
          </p>
        </div>
      )}
    </section>
  );
}
