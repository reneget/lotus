import classNames from "classnames";

export function LotusMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={classNames("shrink-0", className)}
    >
      <g
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M24 5.5c4.4 5.4 4.8 11.8 0 16.8-4.8-5-4.4-11.4 0-16.8Z" />
        <path d="M24 22.5c6.2-3.1 12.4-1.3 16 4.5-6.9 3.2-13 1.3-16-4.5Z" />
        <path d="M24 22.5c-6.2-3.1-12.4-1.3-16 4.5 6.9 3.2 13 1.3 16-4.5Z" />
        <path d="M24 22.8v16.4" />
        <path d="M15.5 12.5 24 22.8l8.5-10.3" opacity="0.35" />
      </g>
      <circle cx="24" cy="42.5" r="2.4" fill="currentColor" />
    </svg>
  );
}

export function LotusWordmark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <LotusMark className="h-8 w-8 text-gold" />
      <div className="leading-none">
        <div className="font-display text-[19px] font-bold tracking-[0.34em] text-fg">
          LOTUS
        </div>
        {!compact && (
          <div className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.28em] text-dim">
            Flow Analyzer
          </div>
        )}
      </div>
    </div>
  );
}
