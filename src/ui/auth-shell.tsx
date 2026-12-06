import type { ReactNode } from "react";
import { Wordmark } from "./wordmark";

/** Sign-in and join: the form on the bed, a print of a board beside it. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col px-6 py-6 md:px-12">
        <Wordmark />
        <div className="flex flex-1 items-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <p className="text-[12px] text-muted">A private whiteboard that syncs and works offline.</p>
      </div>
      <div aria-hidden="true" className="hidden items-center justify-center border-l border-rule bg-bed-2 p-12 md:flex">
        <Plate />
      </div>
    </main>
  );
}

/** A small board, drawn once as the page opens. */
function Plate() {
  const ink = { fill: "none", stroke: "var(--ink)", strokeWidth: 2, pathLength: 1, className: "draw-on" } as const;
  return (
    <svg viewBox="0 0 480 360" className="w-full max-w-[520px]">
      <path d="M8 28h14M28 8v14M472 28h-14M452 8v14M8 332h14M28 352v-14M472 332h-14M452 352v-14" stroke="var(--ink)" strokeWidth="1.5" />
      <rect x="28" y="28" width="424" height="304" fill="var(--plate)" stroke="var(--rule)" />
      <rect x="64" y="72" width="124" height="68" {...ink} style={{ animationDelay: "0ms" }} />
      <path d="M86 98h80M86 116h52" {...ink} strokeWidth={1.5} style={{ animationDelay: "250ms" }} />
      <path d="M188 106c50 0 62 70 108 70" {...ink} style={{ animationDelay: "450ms" }} />
      <path d="M284 168l13 8-13 8" {...ink} style={{ animationDelay: "700ms" }} />
      <ellipse cx="350" cy="176" rx="52" ry="34" {...ink} style={{ animationDelay: "750ms" }} />
      <rect x="92" y="208" width="120" height="88" fill="#fbe7a1" className="fade-on" style={{ animationDelay: "1000ms" }} />
      <path d="M106 236h76M106 254h54M106 272h66" stroke="#172033" strokeWidth="1.5" pathLength={1} className="draw-on" style={{ animationDelay: "1150ms" }} />
      <path d="M268 262l120-26 4 22-120 26z" fill="var(--highlight)" className="fade-on" style={{ animationDelay: "1400ms" }} />
    </svg>
  );
}
