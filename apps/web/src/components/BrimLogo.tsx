interface BrimLogoProps {
  compact?: boolean;
}

export function BrimLogo({ compact = false }: BrimLogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Brim"
      >
        <path d="M4 6H20" stroke="#10B981" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M5 10H19L17.5 19H6.5L5 10Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M6.2 13.5H17.8" stroke="#10B981" strokeWidth="2" strokeLinecap="round" />
      </svg>
      {!compact && (
        <span className="text-[17px] font-semibold tracking-tight text-current">Brim</span>
      )}
    </span>
  );
}
