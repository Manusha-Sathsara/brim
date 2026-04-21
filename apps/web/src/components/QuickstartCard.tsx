"use client";

import { useState } from "react";
import { CustodyMode } from "@/lib/brimApi";

interface QuickstartCardProps {
  virtualKey: string;
  custodyMode: CustodyMode;
  proxyBaseUrl: string;
}

type Lang = "Python" | "TypeScript" | "curl";

export function QuickstartCard({ virtualKey, custodyMode, proxyBaseUrl }: QuickstartCardProps) {
  const [lang, setLang] = useState<Lang>("Python");
  const [copied, setCopied] = useState(false);

  const effectiveKey =
    custodyMode === "ZERO_CUSTODY"
      ? "brm_zc_pass_through"
      : virtualKey || "brm_vk_create_key_first";

  const extraZeroCustodyPython =
    custodyMode === "ZERO_CUSTODY"
      ? '    default_headers={"X-Upstream-Authorization": "Bearer sk-your-key"},\n'
      : "";
  const extraZeroCustodyTs =
    custodyMode === "ZERO_CUSTODY"
      ? '  defaultHeaders: { "X-Upstream-Authorization": "Bearer sk-your-key" },\n'
      : "";
  const extraZeroCustodyCurl =
    custodyMode === "ZERO_CUSTODY"
      ? '  -H "X-Upstream-Authorization: Bearer sk-your-key" \\\n'
      : "";

  const snippets: Record<Lang, string> = {
    Python: `from openai import OpenAI\n\nclient = OpenAI(\n    base_url="${proxyBaseUrl}",\n    api_key="${effectiveKey}",\n${extraZeroCustodyPython})`,
    TypeScript: `import OpenAI from "openai";\n\nconst client = new OpenAI({\n  baseURL: "${proxyBaseUrl}",\n  apiKey: "${effectiveKey}",\n${extraZeroCustodyTs}});`,
    curl: `curl ${proxyBaseUrl}/chat/completions \\\n  -H "Authorization: Bearer ${effectiveKey}" \\\n${extraZeroCustodyCurl}  -H "Content-Type: application/json" \\\n  -d '{"model":"gpt-4o-mini","messages":[{"role":"user","content":"Hello Brim"}]}'`,
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippets[lang]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <section
      data-testid="quickstart-card"
      className="rounded-xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#19191B]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3 dark:border-white/10">
        <div>
          <h2 className="text-sm font-medium text-[#171717] dark:text-[#EDEDED]">2-Line Quickstart</h2>
          <p className="text-xs text-[#525252] dark:text-[#A1A1A6]">Drop-in OpenAI-compatible SDK snippet</p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-black/10 bg-[#F4F4F5] p-0.5 dark:border-white/10 dark:bg-[#141415]">
          {(["Python", "TypeScript", "curl"] as Lang[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setLang(tab)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                lang === tab
                  ? "bg-white text-[#171717] shadow-xs dark:bg-[#232325] dark:text-[#10B981]"
                  : "text-[#525252] hover:text-[#171717] dark:text-[#A1A1A6] dark:hover:text-[#EDEDED]"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 rounded-lg border border-black/10 bg-[#FAFAFA] p-4 dark:border-white/10 dark:bg-[#141415]">
        <pre className="overflow-x-auto font-mono-tabular text-xs leading-relaxed text-[#171717] dark:text-[#EDEDED]">
          <code>{snippets[lang]}</code>
        </pre>
        <button
          type="button"
          onClick={handleCopy}
          className="mt-3 rounded-md border border-black/10 bg-white px-2.5 py-1 text-xs text-[#525252] hover:border-[#10B981] hover:text-[#10B981] dark:border-white/10 dark:bg-[#232325] dark:text-[#A1A1A6]"
        >
          {copied ? "Copied" : "Copy Snippet"}
        </button>
      </div>
    </section>
  );
}
