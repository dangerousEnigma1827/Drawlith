/**
 * The mark: a standing stone (the "lith") with a line drawn across its face, and the pen, in
 * cobalt, still at the end of the stroke. On an ink tile so it holds up as an app icon.
 */
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--inst)" />
      <path d="M6.5 26.5h19" stroke="var(--on-inst)" strokeOpacity=".45" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M9.6 26.5 10.9 9.6c.16-2.1 1.6-3.4 3.6-3.2l6.1.7c1.9.2 3 1.7 2.9 3.6l-.5 15.8z" fill="var(--on-inst)" />
      <path d="M12.6 20c1.5-3.6 3.1-5.3 4.2-5.3 1.6 0 .4 4.4 2.1 4.4.7 0 1.3-.7 1.8-1.7" fill="none" stroke="var(--inst)" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="21.5" cy="15.4" r="2.4" fill="var(--cobalt)" stroke="var(--inst)" strokeWidth="1" />
    </svg>
  );
}

/**
 * The name, set lowercase in the interface face, condensed and heavy; the dot of the i is the
 * same cobalt pen as in the mark.
 */
export function Wordmark({ className = "", size = 24, mark = true }: { className?: string; size?: number; mark?: boolean }) {
  return (
    <span aria-label="Drawlith" role="img" className={`inline-flex items-center gap-2 ${className}`}>
      {mark && <Mark size={size} />}
      <Name />
    </span>
  );
}

/** "drawlith" with the pen for the i's dot. */
export function Name({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`text-[22px] leading-none tracking-[-0.04em] lowercase ${className}`}
      style={{ fontVariationSettings: '"wdth" 78', fontWeight: 760 }}
    >
      drawl
      <span className="relative">
        ı
        <span className="absolute bottom-[0.8em] left-1/2 size-[0.22em] -translate-x-1/2 rounded-full bg-cobalt" />
      </span>
      th
    </span>
  );
}
