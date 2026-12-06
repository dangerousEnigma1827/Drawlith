/** The mark: crop marks around a highlighter swipe — a plate with something marked on it. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 6.5V2h4.5M17.5 2H22v4.5M22 17.5V22h-4.5M6.5 22H2v-4.5" stroke="var(--ink)" strokeWidth="1.8" fill="none" />
      <path d="M5.6 13.6 17.7 9.4l.7 3.5L6.3 17.1z" fill="var(--highlight)" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 text-[17px] leading-6 font-semibold tracking-[-0.01em] ${className}`}>
      <Mark />
      Drawlith
    </span>
  );
}
