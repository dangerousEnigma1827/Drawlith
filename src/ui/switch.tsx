"use client";

export function SwitchFace({ on, small = false }: { on: boolean; small?: boolean }) {
  return (
    <span aria-hidden="true" className={`relative block shrink-0 rounded-full transition-colors ${small ? "ml-1 h-[18px] w-8" : "h-6 w-11"} ${on ? "bg-cobalt" : "bg-rule-strong"}`}>
      <span className={`absolute top-0.5 left-0.5 rounded-full bg-white transition-transform ${small ? "size-3.5" : "size-5"} ${on ? (small ? "translate-x-3.5" : "translate-x-5") : ""}`} />
    </span>
  );
}

/** On or off, at once. */
export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange(v: boolean): void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="block rounded-full">
      <SwitchFace on={on} />
    </button>
  );
}
