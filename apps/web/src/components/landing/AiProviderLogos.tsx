"use client";

export function AiProviderLogos() {
  const providers = [
    {
      name: "OpenAI",
      svg: (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
          <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0-.511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9897 5.9897 0 0 0 3.2502-9.9731zm-10.354 11.2335a4.2407 4.2407 0 0 1-2.4334-1.0772l3.4116-1.9692v-3.9482l2.7629 1.595v3.9168a4.2458 4.2458 0 0 1-3.7411 1.5336zM5.5684 17.654a4.223 4.223 0 0 1-.3656-2.5539l3.4302-1.9785v3.9213l-2.7303 1.5794a4.223 4.223 0 0 1-.3343-0.9683zm-2.3117-7.7773a4.2309 4.2309 0 0 1 2.0678-2.0913v3.9482l-2.7485 1.5886a4.2359 4.2359 0 0 1 0-1.9366v-.4253a4.1802 4.1802 0 0 1 .6807-1.495zm14.8601 4.7891-3.4116 1.9739v-3.9213l2.7303-1.5794a4.2309 4.2309 0 0 1 .6813 3.5268zm2.0678-5.3213-3.4163 1.9739-2.763-1.5951V8.3752a4.2458 4.2458 0 0 1 6.1793 4.2866zM12 8.4419l-3.4116-1.9692v-3.9213a4.2407 4.2407 0 0 1 6.8229 0v3.9213L12 8.4419z" />
        </svg>
      ),
    },
    {
      name: "Anthropic",
      svg: (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
          <path d="M17.18 3.5H21.5L14.42 20.5H10.1L17.18 3.5Z M6.82 3.5H2.5L9.58 20.5H13.9L6.82 3.5Z" />
        </svg>
      ),
    },
    {
      name: "Google Gemini",
      svg: (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
          <path d="M12 2C12 7.52 16.48 12 22 12C16.48 12 12 16.48 12 22C12 16.48 7.52 12 2 12C7.52 12 12 7.52 12 2Z" />
        </svg>
      ),
    },
    {
      name: "Groq",
      svg: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" className="h-4 w-4">
          <circle cx="12" cy="11" r="6.5" />
          <path d="M16.5 15.5V19a2.5 2.5 0 0 1-2.5 2.5h-2" />
          <circle cx="12" cy="11" r="2" fill="currentColor" stroke="none" />
        </svg>
      ),
    },
    {
      name: "Ollama",
      svg: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4">
          <rect x="6" y="7" width="12" height="13" rx="6" />
          <path d="M8.5 7.5V4.5a1.5 1.5 0 0 1 2.7-.9l1.1 1.4" />
          <path d="M15.5 7.5V4.5a1.5 1.5 0 0 0-2.7-.9L11.7 5" />
          <circle cx="10" cy="12" r="1" fill="currentColor" />
          <circle cx="14" cy="12" r="1" fill="currentColor" />
        </svg>
      ),
    },
  ];

  return (
    <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2.5">
      {providers.map((p) => (
        <div
          key={p.name}
          className="group inline-flex items-center gap-2 rounded-lg border border-black/8 bg-black/[0.025] px-2.5 py-1.5 text-xs font-medium text-[#525252] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#10B981]/35 hover:text-[#171717] dark:border-white/8 dark:bg-white/[0.03] dark:text-[#A1A1A6] dark:hover:border-[#10B981]/40 dark:hover:text-[#EDEDED]"
        >
          <span className="text-[#737373] transition-colors group-hover:text-[#10B981] dark:text-[#85858B]">
            {p.svg}
          </span>
          <span>{p.name}</span>
        </div>
      ))}
    </div>
  );
}
