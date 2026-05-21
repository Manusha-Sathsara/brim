"use client";

export function AiProviderLogos() {
  const providers = [
    {
      name: "OpenAI",
      svg: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" className="h-4 w-4">
          <path d="M12 2.5a4.5 4.5 0 0 1 3.9 2.25l3.1 1.79a4.5 4.5 0 0 1 1.65 6.15l-1.55 2.68a4.5 4.5 0 0 1-5.15 2.13L12 21.5a4.5 4.5 0 0 1-3.9-2.25L5 17.46a4.5 4.5 0 0 1-1.65-6.15l1.55-2.68a4.5 4.5 0 0 1 5.15-2.13L12 2.5Z" />
          <circle cx="12" cy="12" r="2.6" />
        </svg>
      ),
    },
    {
      name: "Anthropic",
      svg: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M14.5 4h2.6L22 20h-2.7l-1.1-3.7h-4.7L12.4 20H9.7L14.5 4Z" />
          <path d="M7.2 4h2.4L14.2 20h-2.6L7.2 4Z" />
        </svg>
      ),
    },
    {
      name: "Gemini",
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
