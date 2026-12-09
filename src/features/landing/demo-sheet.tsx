"use client";

import { useEffect, useRef, useState } from "react";
import { useMedia } from "@/lib/use-media";
import { Icon, type IconName } from "@/ui/icons";

/**
 * The landing page's sheet: a small, real piece of the board. You can draw on it with the pen or
 * the marker, and what you draw comes with you when you start (see toElements). A teammate, Mira,
 * is already here and circles the last step once, the way a live collaborator would.
 */

export type DemoTool = "pen" | "marker";
export type DemoStroke = { tool: DemoTool; points: [number, number][] };

const W = 1200;
const H = 600;
const MIRA = "#12b886";
// Mira's loop around "Share": starts above-right, comes round, and overshoots like a hand does.
const LOOP = "M1040 298C1080 330 1066 404 960 410C866 416 852 380 858 346C864 302 930 278 990 282C1030 286 1050 300 1052 318";

const STYLE: Record<DemoTool, { width: number; color: string; opacity: number }> = {
  pen: { width: 3, color: "var(--ink)", opacity: 1 },
  marker: { width: 18, color: "#ffd43b", opacity: 0.45 },
};

/** A smooth path through the points: quadratic curves between midpoints. */
function pathOf(points: [number, number][]) {
  if (points.length < 2) {
    const [x, y] = points[0];
    return `M${x} ${y}l0.01 0`;
  }
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d += `Q${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`;
  }
  const [lx, ly] = points[points.length - 1];
  return `${d}L${lx} ${ly}`;
}

export function DemoSheet({ strokes, onStrokes }: { strokes: DemoStroke[]; onStrokes(next: DemoStroke[]): void }) {
  const svg = useRef<SVGSVGElement>(null);
  const [tool, setTool] = useState<DemoTool>("pen");
  const [live, setLive] = useState<DemoStroke | null>(null);
  const drawing = useRef<DemoStroke | null>(null);
  // A phone sees the middle of the board up close, the way you'd zoom in on one; the note is off to the left.
  const narrow = useMedia("(max-width: 639px)");

  const toSheet = (e: React.PointerEvent): [number, number] => {
    const m = svg.current!.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10];
  };

  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = { tool, points: [toSheet(e)] };
    setLive(drawing.current);
  };
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const s = drawing.current;
    if (!s) return;
    const [x, y] = toSheet(e);
    const [px, py] = s.points[s.points.length - 1];
    if (Math.hypot(x - px, y - py) < 1.5) return;
    drawing.current = { ...s, points: [...s.points, [x, y]] };
    setLive(drawing.current);
  };
  const up = () => {
    const s = drawing.current;
    drawing.current = null;
    setLive(null);
    if (s) onStrokes([...strokes, s]);
  };

  const shown = live ? [...strokes, live] : strokes;
  return (
    <div
      className="preview-frame relative isolate min-h-[380px] flex-1 overflow-hidden rounded-[18px] bg-paper"
      style={{ backgroundImage: "radial-gradient(var(--rule-strong) 1px, transparent 1px)", backgroundSize: "24px 24px", backgroundPosition: "12px 12px" }}
    >
      <svg
        ref={svg}
        viewBox={narrow ? "320 70 860 420" : `0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="A board called Launch plan: a sticky note, three steps from Sketch to Write to Share, and Mira circling Share. Draw on it with the pen or the marker."
        className="absolute inset-0 size-full cursor-crosshair touch-none select-none"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <defs>
          {/* A slight tremor, so ruled shapes read as drawn by hand. */}
          <filter id="hand" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" />
            <feDisplacementMap in="SourceGraphic" scale="3.2" />
          </filter>
        </defs>
        <Board />
        <MiraLoop />
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {shown.map((s, i) => (
            <path key={i} d={pathOf(s.points)} stroke={STYLE[s.tool].color} strokeOpacity={STYLE[s.tool].opacity} strokeWidth={STYLE[s.tool].width} />
          ))}
        </g>
      </svg>

      {/* The board's own corner instruments, as they look in the app. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-2">
        <div className="flex h-11 items-center gap-1 rounded-[12px] bg-inst pr-3.5 pl-2 text-[14px] text-on-inst shadow-inst">
          <Icon name="back" size={16} className="text-on-inst-muted" />
          <span className="ml-1 text-on-inst-muted max-sm:hidden">All boards</span>
          <span className="mx-1 text-on-inst-muted max-sm:hidden">/</span>
          <span className="font-semibold">Launch plan</span>
        </div>
        <div className="flex h-11 items-center gap-1 rounded-[12px] bg-inst p-1 pl-1.5 text-[13px] font-medium text-on-inst-muted shadow-inst">
          <span className="grid size-7 place-items-center rounded-full text-[13px] font-semibold text-white ring-2 ring-inst" style={{ background: MIRA }}>
            M
          </span>
          <span className="flex items-center gap-1 px-2 max-sm:hidden">
            <Icon name="check" size={16} />
            Saved
          </span>
          <span className="ml-0.5 flex h-9 items-center rounded-[8px] bg-inst-2 px-3.5 text-[14px] font-semibold text-on-inst">Share</span>
        </div>
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute bottom-3 left-3 flex h-11 items-center gap-1 rounded-[12px] bg-inst px-1 text-[13px] font-semibold text-on-inst shadow-inst tabular-nums max-md:hidden">
        <span className="grid size-9 place-items-center text-on-inst-muted">
          <Icon name="minus" size={16} />
        </span>
        100%
        <span className="grid size-9 place-items-center text-on-inst-muted">
          <Icon name="plus" size={16} />
        </span>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
        <div role="toolbar" aria-label="Try the pen" className="pointer-events-auto flex h-[60px] items-center gap-0.5 rounded-[14px] bg-inst p-1.5 text-on-inst shadow-inst">
          <TrayButton icon="pen" label="Pen" on={tool === "pen"} onPress={() => setTool("pen")} />
          <TrayButton icon="highlighter" label="Marker" on={tool === "marker"} onPress={() => setTool("marker")} />
          <span aria-hidden="true" className="mx-1 h-6 w-px bg-inst-rule" />
          {strokes.length ? (
            <>
              <TrayButton icon="undo" label="Undo" onPress={() => onStrokes(strokes.slice(0, -1))} />
              <button
                type="button"
                onClick={() => onStrokes([])}
                className="h-12 rounded-[9px] px-3 text-[13px] font-medium text-on-inst-muted outline-none transition-colors hover:bg-inst-2 hover:text-on-inst focus-visible:outline-2 focus-visible:outline-cobalt"
              >
                Clear
              </button>
            </>
          ) : (
            <span className="px-3 text-[14px] whitespace-nowrap text-on-inst-muted">
              Draw anywhere<span className="max-sm:hidden"> on the sheet</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function TrayButton({ icon, label, on = false, onPress }: { icon: IconName; label: string; on?: boolean; onPress(): void }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      onClick={onPress}
      className={`flex h-12 min-w-14 flex-col items-center justify-center gap-0.5 rounded-[9px] px-2 outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cobalt ${
        on ? "bg-cobalt text-on-cobalt" : "text-on-inst hover:bg-inst-2"
      }`}
    >
      <Icon name={icon} size={19} />
      <span aria-hidden="true" className="text-[12.5px] leading-4 font-medium">
        {label}
      </span>
    </button>
  );
}

/** What is already on the board. Text is in the board's handwriting face. */
function Board() {
  const ink = { fill: "none", stroke: "var(--ink)", strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  const hand = { fontFamily: "Excalifont, var(--font-sans)", fill: "var(--ink)" } as const;
  return (
    <g>
      {/* The note. */}
      <g transform="rotate(-3 210 205)">
        <rect x="112" y="118" width="206" height="176" rx="5" fill="#ffec99" />
        <text x="134" y="178" fontSize="25" {...hand} fill="#1b1d23">
          <tspan>Works offline,</tspan>
          <tspan x="134" dy="36">syncs when</tspan>
          <tspan x="134" dy="36">you&apos;re back</tspan>
        </text>
      </g>

      {/* Three steps. */}
      <g filter="url(#hand)">
        <rect x="330" y="300" width="172" height="86" rx="12" {...ink} />
        <rect x="580" y="300" width="172" height="86" rx="12" {...ink} />
        <rect x="870" y="300" width="172" height="86" rx="12" {...ink} />
        <path d="M508 343c22-4 40-3 62 0M556 331l15 12-16 11" {...ink} />
        <path d="M758 343c26 3 52 2 84-1M832 330l15 12-16 12" {...ink} />
        {/* The doc hangs off the step it belongs to. */}
        <path d="M700 262c-8 14-18 26-26 34" {...ink} strokeDasharray="2 9" />
        {/* A line from the note to the first step. */}
        <path d="M300 268c40 6 70 18 90 26" {...ink} strokeDasharray="2 9" />
      </g>
      <text x="416" y="352" textAnchor="middle" fontSize="28" {...hand}>
        Sketch
      </text>
      <text x="666" y="352" textAnchor="middle" fontSize="28" {...hand}>
        Write
      </text>
      <text x="956" y="352" textAnchor="middle" fontSize="28" {...hand}>
        Share
      </text>

      {/* A document page on the same board: typed, not drawn. */}
      <g transform="rotate(1.2 760 180)">
        <rect x="640" y="104" width="250" height="154" rx="9" fill="var(--paper-2)" stroke="var(--rule-strong)" strokeWidth="1.2" />
        <text x="662" y="142" fontSize="17" fontWeight="620" fill="var(--ink)" fontFamily="var(--font-sans)">
          Launch notes
        </text>
        <rect x="662" y="160" width="196" height="7" rx="3.5" fill="var(--rule-strong)" />
        <rect x="662" y="178" width="168" height="7" rx="3.5" fill="var(--rule-strong)" />
        <rect x="662" y="196" width="182" height="7" rx="3.5" fill="var(--rule-strong)" />
        <rect x="662" y="222" width="12" height="12" rx="3" fill="none" stroke="var(--muted)" strokeWidth="1.4" />
        <rect x="684" y="224.5" width="120" height="7" rx="3.5" fill="var(--rule-strong)" />
      </g>
    </g>
  );
}

/**
 * Mira's cursor glides in and circles "Share" once, drawing as it goes. Runs a single time after
 * the page settles; with reduced motion the loop is simply there.
 */
function MiraLoop() {
  const path = useRef<SVGPathElement>(null);
  const cursor = useRef<SVGGElement>(null);
  useEffect(() => {
    const p = path.current;
    const c = cursor.current;
    if (!p || !c) return;
    const len = p.getTotalLength();
    const at = (t: number) => p.getPointAtLength(len * t);
    const place = (x: number, y: number) => c.setAttribute("transform", `translate(${x} ${y})`);
    const reveal = (t: number) => (p.style.strokeDashoffset = String(len * (1 - t)));
    p.style.strokeDasharray = String(len);
    const end = at(1);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      reveal(1);
      place(end.x + 6, end.y + 4);
      return;
    }
    reveal(0);
    const start = at(0);
    const from = { x: 1130, y: 140 };
    place(from.x, from.y);
    const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
    const DELAY = 900;
    const GLIDE = 700;
    const DRAW = 1900;
    let raf = 0;
    const t0 = performance.now();
    const frame = (now: number) => {
      const t = now - t0 - DELAY;
      if (t < 0) {
        raf = requestAnimationFrame(frame);
      } else if (t < GLIDE) {
        const k = ease(t / GLIDE);
        place(from.x + (start.x - from.x) * k, from.y + (start.y - from.y) * k);
        raf = requestAnimationFrame(frame);
      } else if (t < GLIDE + DRAW) {
        const k = ease((t - GLIDE) / DRAW);
        const pt = at(k);
        reveal(k);
        place(pt.x, pt.y);
        raf = requestAnimationFrame(frame);
      } else {
        reveal(1);
        place(end.x + 6, end.y + 4);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <g pointerEvents="none">
      <path ref={path} d={LOOP} fill="none" stroke={MIRA} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ strokeDashoffset: 0 }} />
      <g ref={cursor} transform="translate(1130 140)">
        <path d="M0 0v22l6-6 5 11 4-2-5-11h8z" fill={MIRA} stroke="var(--paper)" strokeWidth="1.5" strokeLinejoin="round" />
        <rect x="16" y="22" width="50" height="24" rx="6" fill={MIRA} />
        <text x="41" y="39" textAnchor="middle" fontSize="14" fontWeight="600" fill="#fff" fontFamily="var(--font-sans)">
          Mira
        </text>
      </g>
    </g>
  );
}

/**
 * The strokes as the engine's own freehand elements, so they open on the new board as if drawn
 * there. The marker becomes the board's highlighter. Fields the engine can derive are left to
 * restoreElements.
 */
export function toElements(strokes: DemoStroke[]) {
  const now = Date.now();
  const rand = () => Math.floor(Math.random() * 2 ** 31);
  return strokes.map((s) => {
    const xs = s.points.map((p) => p[0]);
    const ys = s.points.map((p) => p[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    const marker = s.tool === "marker";
    return {
      id: crypto.randomUUID(),
      type: "freedraw",
      x,
      y,
      width: Math.max(...xs) - x,
      height: Math.max(...ys) - y,
      angle: 0,
      strokeColor: marker ? "#ffd43b" : "#1b1d23",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: marker ? 5 : 2,
      strokeStyle: "solid",
      roughness: marker ? 0 : 1,
      opacity: marker ? 45 : 100,
      groupIds: [],
      frameId: null,
      roundness: null,
      seed: rand(),
      version: 1,
      versionNonce: rand(),
      isDeleted: false,
      boundElements: null,
      updated: now,
      link: null,
      locked: false,
      points: s.points.map(([px, py]) => [px - x, py - y]),
      pressures: marker ? s.points.map(() => 0.5) : [],
      simulatePressure: !marker,
      ...(marker ? { customData: { drawlithHighlight: true } } : {}),
    };
  });
}
