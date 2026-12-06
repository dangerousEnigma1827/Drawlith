import type { ReactNode } from "react";
import { Wordmark } from "./wordmark";

/**
 * Sign-in and join happen on a board: the page is the canvas, with a few things already drawn
 * around the edges, and the form is a sheet of paper laid on top.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main
      className="relative flex min-h-dvh flex-col overflow-hidden"
      style={{ backgroundImage: "radial-gradient(var(--rule) 1px, transparent 1px)", backgroundSize: "22px 22px" }}
    >
      <Board />
      <div className="relative z-10 px-5 pt-5 sm:px-8 sm:pt-7">
        <Wordmark size={28} />
      </div>
      <div className="relative z-10 flex flex-1 items-center justify-center px-4 py-10">
        <div className="settle w-full max-w-[420px] rounded-[12px] border border-rule bg-paper p-7 shadow-doc sm:p-9">{children}</div>
      </div>
      <p className="relative z-10 px-5 pb-5 text-center text-[13px] text-muted sm:px-8">A private whiteboard that syncs and works offline.</p>
    </main>
  );
}

/** What's already on the board, drawn once as the page opens. Kept to the edges, clear of the form. */
function Board() {
  const ink = { fill: "none", stroke: "var(--ink)", strokeWidth: 2, strokeLinecap: "round", pathLength: 1, className: "draw-on" } as const;
  const at = (ms: number) => ({ animationDelay: `${ms}ms` });
  return (
    <svg aria-hidden="true" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="pointer-events-none absolute inset-0 hidden size-full md:block">
      {/* Left: a note and a plan. */}
      <g transform="rotate(-3 210 250)">
        <rect x="120" y="170" width="170" height="160" rx="4" fill="var(--note)" className="fade-on" style={at(200)} />
        <path d="M144 214h110M144 240h80M144 266h96" stroke="#1b1d23" strokeWidth="2" strokeLinecap="round" pathLength={1} className="draw-on" style={at(450)} />
      </g>
      <rect x="150" y="560" width="200" height="110" rx="10" {...ink} style={at(300)} />
      <path d="M180 600h120M180 628h76" {...ink} strokeWidth={1.75} style={at(600)} />
      <path d="M250 670c0 60 40 90 110 96" {...ink} style={at(800)} />
      <path d="M346 754l16 12-18 8" {...ink} style={at(1000)} />
      {/* Right: an idea being connected, and you, selecting it. */}
      <ellipse cx="1220" cy="250" rx="110" ry="64" {...ink} style={at(400)} />
      <path d="M1180 244h80M1196 266h48" {...ink} strokeWidth={1.75} style={at(650)} />
      <path d="M1220 314c-10 80-60 120-120 150" {...ink} style={at(850)} />
      <path d="M1114 446l-16 20 24 2" {...ink} style={at(1050)} />
      <path d="M1130 560l60 -50 60 50 -60 50z" {...ink} style={at(700)} />
      <g className="fade-on" style={at(1300)}>
        <rect x="1060" y="490" width="260" height="140" fill="none" stroke="var(--cobalt)" strokeWidth="1.5" />
        {[
          [1060, 490],
          [1320, 490],
          [1060, 630],
          [1320, 630],
        ].map(([x, y]) => (
          <rect key={`${x}${y}`} x={x - 5} y={y - 5} width="10" height="10" rx="2" fill="var(--paper)" stroke="var(--cobalt)" strokeWidth="1.5" />
        ))}
        <path d="M1328 640l0 26 7-7 6 13 5-2-6-13 10 0z" fill="var(--cobalt)" stroke="var(--paper)" strokeWidth="1.5" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
