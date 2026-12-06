/** The mark: an ink tile with one drawn stroke, and the pen (you, in cobalt) still on it. */
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="6" fill="var(--inst)" />
      <path d="M5.5 15.5c2.2-5.6 4.4-8 6-8 2.2 0 .6 6.4 3 6.4 1.1 0 1.9-1.2 2.6-2.6" fill="none" stroke="var(--on-inst)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="17.6" cy="10.6" r="2.1" fill="var(--cobalt)" />
    </svg>
  );
}

export function Wordmark({ className = "", size = 24 }: { className?: string; size?: number }) {
  return (
    <span className={`inline-flex items-center gap-2 text-[17px] leading-6 font-semibold tracking-[-0.01em] ${className}`}>
      <Mark size={size} />
      Drawlith
    </span>
  );
}
