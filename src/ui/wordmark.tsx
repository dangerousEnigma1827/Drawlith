/** The wordmark: a stone slab (lith) with a pen stroke across it. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 text-[17px] font-semibold tracking-tight ${className}`}>
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <rect x="2" y="3" width="18" height="16" rx="3" fill="var(--graphite)" />
        <path d="M5.5 13.5c2.5-3 5-4.5 11-5" stroke="var(--highlight)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      </svg>
      Drawlith
    </span>
  );
}
