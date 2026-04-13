interface BrimLogoProps {
  compact?: boolean;
}

export function BrimLogo({ compact = false }: BrimLogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width="28"
        height="28"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Brim logo"
      >
        <path d="M4 6H20" stroke="#10B981" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M5 10H19L17.5 19H6.5L5 10Z" stroke="#E2E8F0" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M6.2 13.5H17.8" stroke="#10B981" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <div>
        <div className="flex items-center gap-2">
          <span className="text-base font-semibold tracking-tight text-[#F1F5F9]">Brim</span>
          <span className="rounded border border-[#243040] bg-[#1A222E] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#10B981]">
            v0.1
          </span>
        </div>
        <p className="text-xs text-[#94A3B8]">Never spill past your limit.</p>
      </div>
    </div>
  );
}
