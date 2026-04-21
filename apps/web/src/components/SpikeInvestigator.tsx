"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { indexRagContext, investigateSpike, RagInvestigationResult } from "@/lib/brimApi";

interface SpikeInvestigatorProps {
  token?: string | null;
}

export function SpikeInvestigator({ token }: SpikeInvestigatorProps) {
  const [sourceRef, setSourceRef] = useState("PR #118");
  const [incidentContent, setIncidentContent] = useState("");
  const [indexedStatus, setIndexedStatus] = useState<string>("");
  const [question, setQuestion] = useState("Why did coding-agent trigger loop alerts at 03:14 UTC?");
  const [result, setResult] = useState<RagInvestigationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleIndex = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !incidentContent.trim()) return;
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
    if (!token || !question.trim()) return;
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
    <section className="rounded-lg border border-[#243040] bg-[#121821] p-5">
      <div className="border-b border-[#243040] pb-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#F1F5F9]">Investigate Spike (RAG Assistant)</h2>
          <span className="rounded border border-[#06B6D4]/40 bg-[#06B6D4]/10 px-2 py-0.5 font-mono-tabular text-[11px] text-[#06B6D4]">
            pgvector + BM25 RRF
          </span>
        </div>
        <p className="mt-0.5 text-xs text-[#94A3B8]">
          Retrieves indexed PR/deploy notes &amp; anomaly summaries with verified citations
        </p>
      </div>

      <form onSubmit={handleIndex} className="mt-4 space-y-2.5 border-b border-[#243040] pb-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div>
            <label htmlFor="rag-source-ref" className="block text-[11px] font-medium text-[#94A3B8]">
              Spike Source Ref
            </label>
            <input
              id="rag-source-ref"
              value={sourceRef}
              onChange={(e) => setSourceRef(e.target.value)}
              className="mt-1 w-full rounded border border-[#243040] bg-[#0B0F14] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F1F5F9] focus:border-[#06B6D4] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="rag-incident-context" className="block text-[11px] font-medium text-[#94A3B8]">
              Incident Context
            </label>
            <input
              id="rag-incident-context"
              value={incidentContent}
              onChange={(e) => setIncidentContent(e.target.value)}
              placeholder="e.g. Deploy sha:a81f2 increased retry_max from 2 to 50..."
              className="mt-1 w-full rounded border border-[#243040] bg-[#0B0F14] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-[#06B6D4] focus:outline-none"
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <button
            type="submit"
            disabled={!token || busy || !incidentContent.trim()}
            className="rounded border border-[#243040] bg-[#1A222E] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] hover:border-[#06B6D4] disabled:opacity-40"
          >
            Index Context
          </button>
          {indexedStatus && (
            <span data-testid="rag-indexed-status" className="font-mono-tabular text-xs text-[#06B6D4]">
              {indexedStatus}
            </span>
          )}
        </div>
      </form>

      <form onSubmit={handleInvestigate} className="mt-4 space-y-2.5">
        <label htmlFor="rag-question" className="block text-xs font-medium text-[#94A3B8]">
          Ask RAG Spike Assistant
        </label>
        <div className="flex gap-2">
          <input
            id="rag-question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="flex-1 rounded border border-[#243040] bg-[#0B0F14] px-3 py-2 text-xs text-[#F1F5F9] focus:border-[#06B6D4] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!token || busy}
            className="rounded bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-[#0B0F14] hover:bg-[#10B981]/90 disabled:opacity-40"
          >
            Investigate Spike
          </button>
        </div>
      </form>

      {error && <p className="mt-3 text-xs text-[#EF4444]">{error}</p>}

      {result && (
        <div
          data-testid="rag-answer-card"
          className="mt-4 rounded border border-[#243040] bg-[#0B0F14] p-3.5"
        >
          <p className="text-xs leading-relaxed text-[#F1F5F9]">{result.answer}</p>
          <div data-testid="rag-citations" className="mt-3 flex flex-wrap gap-2">
            {result.citations.map((c) => (
              <span
                key={c.chunk_id}
                className="rounded border border-[#06B6D4]/40 bg-[#06B6D4]/10 px-2 py-0.5 font-mono-tabular text-[11px] text-[#06B6D4]"
              >
                {c.source_ref ? `${c.source_ref} · ` : ""}{c.chunk_id.slice(0, 8)} · {c.quote}
              </span>
            ))}
          </div>
          <p className="mt-2 font-mono-tabular text-[11px] text-[#94A3B8]">
            {result.status === "VERIFIED"
              ? `Verified ${result.citations.length} verbatim citation${result.citations.length === 1 ? "" : "s"}`
              : "Insufficient verified telemetry for this query window"}
          </p>
        </div>
      )}
    </section>
  );
}
