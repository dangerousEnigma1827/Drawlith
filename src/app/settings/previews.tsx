"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { inkOnBoard, paperOf } from "@/features/editor/dark-canvas";
import type { Pen } from "@/features/editor/editor-ui";
import { penFor } from "@/features/editor/new-styles";
import { previewPath, shapeById, SHAPES, type ShapeDef } from "@/features/editor/shape-defs";
import { dockLayout } from "@/features/editor/toolbar";
import { TOOLS, type Tool } from "@/features/editor/chrome/tools";
import { FACES, faceFile, MORE_FACES } from "@/lib/faces";
import type { Preferences, ToolSlot } from "@/lib/preferences";
import { useTheme } from "@/lib/theme";
import { Icon } from "@/ui/icons";
import { snapped, type Box } from "./snap";

/**
 * Small working pictures of what each setting does. They use what the board uses: its colours in this
 * theme, its grid, the styles new things get, the toolbar's own fitting, and lines drawn by the same
 * sketching code (made once with rough.js, so the page doesn't load the engine).
 */

const [W, H] = [96, 56];
/** A 96 by 56 box and an arrow's line, sketched and rough. */
const BOX = [
  "M0 0C17.2 -0.7 40.2 0.7 96 0M0 0C28.6 1.2 58.8 -0.2 96 0M96 0C95.3 15 95.3 27.4 96 56M96 0C95.7 12.1 96 25.3 96 56M96 56C66 58.2 32.1 56.7 0 56M96 56C68.2 56.4 41.9 56.6 0 56M0 56C-0.6 36.3 -0.9 11.4 0 0M0 56C-0.2 41.8 1 26.1 0 0",
  "M-4 -2.5C22.7 1.4 38.6 0.9 92.9 -2.5M-1.1 -0.3C31.7 1.3 68.3 1.3 95.9 -1.5M93.5 -0.5C96.2 19.3 97.9 37.2 99.5 59.8M96.2 0.8C95.6 15.6 97.9 31.6 97.7 56.9M94.7 53C64.7 55.1 37 55.5 1.7 58.4M94.8 58C72.6 57.2 50.7 57.4 1.1 56.6M-2.1 52.1C2.7 47 2.4 35.3 0.3 -0.9M-0.9 58C0.8 35.4 -0.1 16.6 -1.8 1.8",
];
const ROUND_BOX = [
  "M14 0C25.6 -0.9 43 0.5 82 0M14 0C34 1 55.7 -0.4 82 0M82 0C90.3 -0.3 94.2 4.1 96 14M82 0C92.7 -0.7 95.9 3 96 14M96 14C95 22.8 95.9 32.7 96 42M96 14C97 22.9 96.3 32.2 96 42M96 42C96.2 52.1 90.7 56 82 56M96 42C98 51.8 93.3 57.1 82 56M82 56C60.3 55.1 39.1 55.3 14 56M82 56C61.5 55.6 40.1 57.1 14 56M14 56C3.5 58 -1.2 51 0 42M14 56C3.7 55.9 1.3 52 0 42M0 42C-0.8 34.2 1.1 31.7 0 14M0 42C-0.4 33.1 0.1 22.5 0 14M0 14C-0.9 6.6 5.8 -1.2 14 0M0 14C0.3 4 2.6 2.1 14 0",
  "M10 -2.5C31.1 1.1 41.4 0.6 78.9 -2.5M12.9 -0.3C35.9 0.7 62.7 0.7 81.9 -1.5M82 0C89.7 -2.5 95.5 4.1 96.9 17.1M83.2 1.1C95.7 -1 96.9 4 97.2 18M95.9 17.4C97 26 98.1 31.7 95.3 45.7M94.6 14.2C94.4 22.4 96.8 27.7 96.7 43.6M96 42C93.5 50.7 89.6 55.8 79.6 60M98.3 43.2C94 48.9 86.8 57.9 77.8 51.8M82.3 55.1C59 58.1 29.5 55 18 58.3M80.2 57.8C66.3 55.5 48.4 56.3 15.8 55.6M14 56C7.6 59.3 3.7 50.4 -3 39.5M16.7 52.9C5.6 59.8 -1.9 53.3 4.2 44.1M-0.8 45.1C3.8 29.6 3.1 26.9 0.8 16.4M-0.9 40C-1 30.3 -0.1 21.8 0.6 15.1M0 14C1.3 7.7 5.7 -3 16.3 -3.7M1.5 16.9C2.8 3.4 6.1 1.5 16.8 3.2",
];
const LINE = [
  "M0.3 0.9C7.8 0.2 30.1 -2.8 44.2 -2.7C58.2 -2.7 77.7 0.7 84.5 1.1M-1 0.3C7 -0.2 32.3 -4.5 46.4 -4.7C60.6 -4.8 77.5 -1.5 84 -0.7",
  "M0.6 2C8.3 1.2 29 -2.4 43 -2.3C57.1 -2.2 78.1 2.4 85.1 2.6M-2.5 0.6C6.3 0.1 34 -6.6 48.4 -7C62.8 -7.3 77.5 -2.9 83.9 -1.6",
];
const drawn = (clean: string, sketched: string[], roughness: number) => (roughness === 0 ? clean : sketched[roughness > 1 ? 1 : 0]);

/** The typefaces under names of their own. The browser reads a file when something is written in it, not before. */
export const faceName = (id: number) => `"Preview ${id}", sans-serif`;
export const PreviewFaces = () => <style>{[...FACES, ...MORE_FACES].map((f) => `@font-face{font-family:"Preview ${f.id}";src:url("${faceFile(f.id)}") format("woff2");font-display:swap}`).join("")}</style>;

const useDark = () => useTheme()[0] === "dark";

const lineOf = (p: Pen, paper: string, dark: boolean) => ({
  stroke: inkOnBoard(p.strokeColor, paper, dark),
  // As the engine draws them: a broken line a little thicker, and drawn once.
  strokeWidth: p.strokeStyle === "solid" ? p.strokeWidth : p.strokeWidth + 0.5,
  strokeDasharray: p.strokeStyle === "dashed" ? `8 ${8 + p.strokeWidth}` : p.strokeStyle === "dotted" ? `1.5 ${6 + p.strokeWidth}` : undefined,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
});

/** A new shape, as your settings make it. */
function NewShape({ pen, id, paper }: { pen: Pen; id: string; paper: string }) {
  const dark = useDark();
  const round = pen.roundness === "round";
  const fill = pen.backgroundColor;
  const pattern = pen.fillStyle !== "solid";
  const gap = pen.strokeWidth * 4;
  const outline = drawn(round ? `M14 0H${W - 14}Q${W} 0 ${W} 14V${H - 14}Q${W} ${H} ${W - 14} ${H}H14Q0 ${H} 0 ${H - 14}V14Q0 0 14 0Z` : `M0 0H${W}V${H}H0Z`, round ? ROUND_BOX : BOX, pen.roughness);
  return (
    <g opacity={pen.opacity / 100}>
      {fill !== "transparent" && (
        <>
          {pattern && (
            <pattern id={id} width={gap} height={gap} patternUnits="userSpaceOnUse" patternTransform="rotate(49)">
              <path d={`M0 0V${gap}${pen.fillStyle === "cross-hatch" ? `M0 0H${gap}` : ""}`} stroke={fill} strokeWidth={Math.max(1, pen.strokeWidth)} />
            </pattern>
          )}
          <rect width={W} height={H} rx={round ? 14 : 0} fill={pattern ? `url(#${id})` : fill} />
        </>
      )}
      <path d={outline} fill="none" {...lineOf(pen, paper, dark)} />
    </g>
  );
}

function NewArrow({ pen, paper }: { pen: Pen; paper: string }) {
  const dark = useDark();
  const line = lineOf(pen, paper, dark);
  return (
    <g opacity={pen.opacity / 100} {...line} fill="none">
      <path d={drawn("M0 0Q45 -5 84 0", LINE, pen.roughness)} />
      {pen.endArrowhead === "arrow" ? (
        <path d="M60 -9L84 0L60 9" strokeDasharray="none" />
      ) : pen.endArrowhead ? (
        <path d="M70 -6.3L84 0L70 6.3Z" fill={pen.endArrowhead.endsWith("outline") ? "none" : line.stroke} strokeDasharray="none" />
      ) : null}
    </g>
  );
}

/** A piece of a new board at its real size: its background and grid, in this theme. */
function Board({ prefs, height, label, children }: { prefs: Preferences; height: number; label: string; children(width: number): ReactNode }) {
  const dark = useDark();
  const svg = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(svg.current!);
    return () => ro.disconnect();
  }, []);
  const lines = (length: number) => Array.from({ length: prefs.grid ? Math.ceil(length / prefs.gridSize) : 0 }, (_, i) => i);
  // Every fifth line is firm, the others are dashed.
  const look = (i: number) => (i % 5 ? { stroke: inkOnBoard("#e5e5e5", prefs.background, dark), strokeDasharray: "3 3" } : { stroke: inkOnBoard("#dddddd", prefs.background, dark) });
  return (
    <svg ref={svg} role="group" aria-label={label} className="block w-full touch-pan-y rounded-[8px] border border-rule select-none" style={{ height, background: paperOf(prefs.background, dark) }}>
      <g aria-hidden="true" transform="translate(.5 .5)">
        {lines(width).map((i) => (
          <line key={`v${i}`} x1={i * prefs.gridSize} x2={i * prefs.gridSize} y2={height} {...look(i)} />
        ))}
        {lines(height).map((i) => (
          <line key={`h${i}`} y1={i * prefs.gridSize} y2={i * prefs.gridSize} x2={width} {...look(i)} />
        ))}
      </g>
      {width > 0 && children(width)}
    </svg>
  );
}

const BOARD_H = 128;

/** Two shapes on a new board. One can be moved, and snaps as it will there. */
export function CanvasPreview({ prefs }: { prefs: Preferences }) {
  const dark = useDark();
  // Where it was put; where it lands follows from the settings, so switching one on shows at once.
  const [at, setAt] = useState({ x: 33, y: 29 });
  const grip = useRef<{ x: number; y: number } | null>(null);
  const pen = penFor(prefs, "shape");
  const grid = prefs.snapToGrid ? prefs.gridSize : null;
  const objects = prefs.snapToObjects;
  return (
    <div className="py-4">
      <Board prefs={prefs} height={BOARD_H} label="A new board with these settings">
        {(width) => {
          const other: Box = { x: Math.max(165, Math.round(width / 2) - 15), y: 35, w: W, h: H };
          const kept = (p: { x: number; y: number }) => ({ x: Math.min(width - W - 4, Math.max(4, p.x)), y: Math.min(BOARD_H - H - 4, Math.max(4, p.y)) });
          const to = snapped({ ...kept(at), w: W, h: H }, other, { grid, objects });
          const guide = { stroke: dark ? "#ff0000" : "#ff6b6b", strokeWidth: 1 };
          return (
            <>
              <g transform={`translate(${other.x} ${other.y})`} aria-hidden="true">
                <NewShape paper={prefs.background} pen={pen} id="still" />
              </g>
              <g aria-hidden="true" {...guide}>
                {to.lineX !== null && <line x1={to.lineX} x2={to.lineX} y1={Math.min(to.y, other.y)} y2={Math.max(to.y, other.y) + H} />}
                {to.lineY !== null && <line y1={to.lineY} y2={to.lineY} x1={Math.min(to.x, other.x)} x2={Math.max(to.x, other.x) + W} />}
              </g>
              <g
                role="button"
                aria-label="A shape to try it with. Arrow keys move it."
                tabIndex={0}
                transform={`translate(${to.x} ${to.y})`}
                className="cursor-move touch-none"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  grip.current = { x: e.clientX - to.x, y: e.clientY - to.y };
                }}
                onPointerMove={(e) => grip.current && setAt(kept({ x: e.clientX - grip.current.x, y: e.clientY - grip.current.y }))}
                onPointerUp={() => (grip.current = null)}
                onPointerCancel={() => (grip.current = null)}
                onKeyDown={(e) => {
                  const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [0, 0];
                  if (!dx && !dy) return;
                  e.preventDefault();
                  // Past the reach of a line it is held by, or it could never leave.
                  const step = grid ?? (objects ? 9 : 5);
                  setAt(kept({ x: to.x + dx * step, y: to.y + dy * step }));
                }}
              >
                <NewShape paper={prefs.background} pen={pen} id="moved" />
                <rect x="-4" y="-4" width={W + 8} height={H + 8} fill="transparent" stroke="var(--cobalt)" />
              </g>
            </>
          );
        }}
      </Board>
      <p className="mt-1.5 text-[13px] text-muted">
        Drag the selected shape: it {objects ? `lines up with the other one${grid ? ", or lands on the grid" : ""}` : grid ? "lands on the grid" : "stops wherever you let go"}.
      </p>
    </div>
  );
}

/** A shape, an arrow and a text as new ones start. */
export function NewThingsPreview({ prefs }: { prefs: Preferences }) {
  const dark = useDark();
  const text = penFor(prefs, "text");
  return (
    <div className="py-4">
      <Board prefs={{ ...prefs, grid: false }} height={88} label="A new shape, arrow and text">
        {() => (
          <g aria-hidden="true">
            <g transform="translate(16 16)">
              <NewShape paper={prefs.background} pen={penFor(prefs, "shape")} id="new" />
            </g>
            <g transform="translate(122 44)">
              <NewArrow paper={prefs.background} pen={penFor(prefs, "line")} />
            </g>
            <text x="220" y="44" dominantBaseline="central" fill={inkOnBoard(text.strokeColor, prefs.background, dark)} opacity={text.opacity / 100} fontSize={text.fontSize} style={{ fontFamily: faceName(text.fontFamily) }}>
              New idea
            </text>
          </g>
        )}
      </Board>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pictures of a choice, inside it

/** A board in light or dark: its bars, a shape and the toolbar, in that theme's own colours. */
function MiniBoardIn({ dark }: { dark: boolean }) {
  return (
    <svg viewBox="0 0 72 44" className="block size-full" aria-hidden="true">
      <rect width="72" height="44" fill={paperOf("#ffffff", dark)} />
      <g fill="var(--inst)">
        <rect x="3" y="3" width="18" height="6" rx="2" />
        <rect x="57" y="3" width="12" height="6" rx="2" />
        <rect x="19" y="34" width="34" height="7" rx="2" />
      </g>
      <rect x="21" y="36" width="5" height="3" rx="1" fill="var(--cobalt)" />
      <path d="M29 37.5h3m3 0h3m3 0h3m3 0h3" stroke="var(--on-inst)" strokeWidth="1.5" />
      <rect x="25" y="14" width="22" height="13" fill="none" stroke="var(--ink)" />
    </svg>
  );
}
export function ThemePicture({ theme }: { theme: Preferences["theme"] }) {
  // Each half sets the colours of its theme for what is in it, whichever the page is in.
  const light = (
    <span className="light-surface absolute inset-0">
      <MiniBoardIn dark={false} />
    </span>
  );
  return (
    <span aria-hidden="true" className="relative block h-11 w-[72px] overflow-hidden rounded-[5px] border border-rule-strong">
      {theme !== "dark" && light}
      {theme !== "light" && (
        <span className={`dark absolute inset-0 ${theme === "system" ? "[clip-path:polygon(100%_0,100%_100%,0_100%)]" : ""}`}>
          <MiniBoardIn dark />
        </span>
      )}
    </span>
  );
}

/** At its real size, where sketching shows most. */
const SMALL_BOX = "M0 0C9.4 -1.4 20.6 -0.8 54 0M0 0C12.3 -0.8 22.6 -1.1 54 0M54 0C55.1 9.7 55.7 18.8 54 30M54 0C54.5 10.1 53.2 19.2 54 30M54 30C38.8 31.1 21.4 31.6 0 30M54 30C37.3 29.2 18.9 29.9 0 30M0 30C1.8 25.3 -0.6 16 0 0M0 30C1 23.1 -0.5 15 0 0";
export const FinishPicture = ({ clean }: { clean: boolean }) => (
  <svg width="62" height="38" viewBox="-4 -4 62 38" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
    <path d={clean ? "M0 0H54V30H0Z" : SMALL_BOX} />
  </svg>
);

export const WeightPicture = ({ weight }: { weight: number }) => (
  <svg width="44" height="16" viewBox="0 0 44 16" stroke="currentColor" strokeWidth={weight} strokeLinecap="round" aria-hidden="true">
    <path d="M4 8h36" />
  </svg>
);

/** The size itself, in the typeface new text gets. */
export const SizePicture = ({ size, face }: { size: number; face: number }) => (
  <span aria-hidden="true" className="grid h-10 w-12 place-items-center leading-none" style={{ fontSize: size, fontFamily: faceName(face) }}>
    Aa
  </span>
);

export const BackgroundPicture = ({ color }: { color: string }) => <span aria-hidden="true" className="block h-7 w-11 rounded-[5px] border border-rule-strong" style={{ background: paperOf(color, useDark()) }} />;

export const GridPicture = ({ size }: { size: number }) => (
  <svg width="44" height="28" viewBox="0 0 44 28" stroke="currentColor" opacity=".7" aria-hidden="true">
    {/* Half size, so that the widest shows more than one line. */}
    {Array.from({ length: Math.ceil(44 / (size / 2)) }, (_, i) => (
      <path key={`v${i}`} d={`M${i * (size / 2) + 2} 0V28`} strokeWidth=".8" />
    ))}
    {Array.from({ length: Math.ceil(28 / (size / 2)) }, (_, i) => (
      <path key={`h${i}`} d={`M0 ${i * (size / 2) + 2}H44`} strokeWidth=".8" />
    ))}
  </svg>
);

export const BoardsPicture = ({ view }: { view: Preferences["boardsView"] }) => (
  <svg width="60" height="34" viewBox="0 0 60 34" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
    {view === "grid"
      ? [2, 22, 42].map((x) => (
          <g key={x}>
            <rect x={x} y="3" width="16" height="17" rx="2" />
            <path d={`M${x + 1} 26h11`} />
          </g>
        ))
      : [3, 14, 25].map((y) => (
          <g key={y}>
            <rect x="2" y={y} width="9" height="6" rx="1" />
            <path d={`M17 ${y + 3}h20M50 ${y + 3}h7`} />
          </g>
        ))}
  </svg>
);

export function ShapePicture({ def, size = 18 }: { def: ShapeDef; size?: number }) {
  const k = (size - 3) / Math.max(...def.size);
  const [w, h] = [def.size[0] * k, def.size[1] * k];
  return (
    <svg width={size} height={size} viewBox={`${-(size - w) / 2} ${-(size - h) / 2} ${size} ${size}`} aria-hidden="true" className="shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <path d={previewPath(def, w, h)} />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// The workspace

const TOOL: Record<Exclude<ToolSlot, "shapes" | "library">, Tool> = {
  select: TOOLS.selection,
  hand: TOOLS.hand,
  lines: TOOLS.arrow,
  draw: TOOLS.freedraw,
  text: TOOLS.text,
  note: TOOLS.sticky,
  frame: TOOLS.frame,
  image: TOOLS.image,
  eraser: TOOLS.eraser,
  laser: TOOLS.laser,
};
/** A laptop's width, and enough height to show what is where. */
const [SCREEN_W, SCREEN_H] = [1280, 420];

/** A board as it opens for you: which tools stand in the toolbar and in which order, and which panels are open. */
export function WorkspacePreview({ prefs }: { prefs: Preferences }) {
  const dark = useDark();
  const pen = penFor(prefs, "shape");
  const dock = dockLayout({ width: SCREEN_W, narrow: false, canEdit: true, open: false, density: prefs.toolbar, tools: prefs });
  const first = shapeById(prefs.firstShape) ?? SHAPES[0];
  const tools = [...dock.shown, "more" as const].map((slot) => {
    const label = slot === "more" ? "More" : slot === "shapes" ? first.label : slot === "library" ? "Library" : TOOL[slot].label;
    return { slot, label, rule: dock.rules.has(slot), width: dock.labels ? Math.max(56, label.length * 7.2 + 16) : 44 };
  });
  const trayW = tools.reduce((x, t) => x + t.width + 2 + (t.rule ? 11 : 0), 8);
  const trayH = dock.labels ? 60 : 52;
  const trayY = SCREEN_H - 12 - trayH;
  const starts = tools.map((_, i) => tools.slice(0, i).reduce((x, t) => x + t.width + 2 + (t.rule ? 11 : 0), Math.max(210, (SCREEN_W - trayW) / 2) + 4) + (tools[i].rule ? 11 : 0));
  const [shapeX, shapeY, k] = [544, 152, 2];
  const panelH = SCREEN_H - 68 - 84;
  const paper = { fill: "var(--paper)", stroke: "var(--rule)", strokeWidth: 1.5 };
  const says = [
    prefs.toolbar === "hidden" ? "no toolbar" : `a toolbar with ${tools.map((t) => t.label).join(", ")}`,
    prefs.properties === "full" ? "the properties panel on the right" : prefs.properties === "compact" ? "a small style bar by the selection" : "no properties",
    prefs.outline ? "the outline on the left" : "no outline",
  ];
  return (
    <div className="py-4">
      <svg role="img" aria-label={`A board as it opens: ${says.join("; ")}.`} viewBox={`0 0 ${SCREEN_W} ${SCREEN_H}`} className="block h-auto w-full rounded-[8px] border border-rule" style={{ background: paperOf(prefs.background, dark) }} fontSize="14" fontWeight="520">
        <g transform={`translate(${shapeX} ${shapeY}) scale(${k})`}>
          <NewShape paper={prefs.background} pen={pen} id="placed" />
        </g>
        <rect x={shapeX - 8} y={shapeY - 8} width={W * k + 16} height={H * k + 16} fill="none" stroke="var(--cobalt)" strokeWidth="2" />

        {/* The bars that are always there */}
        <g fill="var(--inst)">
          <rect x="12" y="12" width="210" height="44" rx="12" />
          <rect x={SCREEN_W - 154} y="12" width="142" height="44" rx="12" />
          <rect x="12" y={SCREEN_H - 56} width="181" height="44" rx="12" />
        </g>
        <g color="var(--on-inst)" fill="var(--on-inst)">
          <Icon name="back" x="24" y="24" />
          <text x="54" y="39">
            New board
          </text>
          <Icon name="undo" x="28" y={SCREEN_H - 44} />
          <Icon name="redo" x="66" y={SCREEN_H - 44} />
          <text x="112" y={SCREEN_H - 29}>
            100%
          </text>
          <Icon name="more" x={SCREEN_W - 46} y="24" />
        </g>
        <rect x={SCREEN_W - 142} y="17" width="82" height="34" rx="8" fill="var(--cobalt)" />
        <text x={SCREEN_W - 101} y="39" textAnchor="middle" fill="var(--on-cobalt)">
          Share
        </text>

        {prefs.outline && (
          <g>
            <rect x="12" y="68" width="300" height={panelH} rx="12" {...paper} />
            <text x="28" y="98" fill="var(--ink)" fontWeight="600">
              Outline
            </text>
            <text x="100" y="98" fill="var(--muted)">
              Layers
            </text>
            <path d="M12 116H312" stroke="var(--rule)" strokeWidth="1.5" />
            <path d="M28 146H190M44 176H170M44 206H220M28 236H150" stroke="var(--rule-strong)" strokeWidth="6" strokeLinecap="round" />
          </g>
        )}

        {prefs.properties === "full" && (
          <g fill="var(--ink)">
            <rect x={SCREEN_W - 300} y="68" width="288" height={panelH} rx="12" {...paper} />
            <text x={SCREEN_W - 284} y="98" fontWeight="600">
              Rectangle
            </text>
            <path d={`M${SCREEN_W - 300} 116H${SCREEN_W - 12}`} stroke="var(--rule)" strokeWidth="1.5" />
            <text x={SCREEN_W - 284} y="142">
              Stroke colour
            </text>
            {[inkOnBoard("#1b1d23", prefs.background, dark), "#e03131", "#2f9e44", "#1971c2", "#7048e8"].map((c, i) => (
              <rect key={c} x={SCREEN_W - 284 + i * 52} y="154" width="46" height="32" rx="8" fill={c} stroke="rgb(128 128 128 / 0.4)" />
            ))}
            <text x={SCREEN_W - 284} y="216">
              Weight
            </text>
            <rect x={SCREEN_W - 284} y="228" width="256" height="44" rx="10" fill="var(--paper-2)" />
            {[1, 2, 4].map((w, i) => (
              <g key={w}>
                {w === pen.strokeWidth && <rect x={SCREEN_W - 280 + i * 83} y="232" width="81" height="36" rx="7" fill="var(--cobalt-soft)" />}
                <path d={`M${SCREEN_W - 256 + i * 83} 250h34`} stroke={w === pen.strokeWidth ? "var(--cobalt)" : "var(--ink)"} strokeWidth={w} strokeLinecap="round" />
              </g>
            ))}
          </g>
        )}
        {prefs.properties === "compact" && (
          <g color="var(--on-inst)">
            <rect x={shapeX + (W * k) / 2 - 106} y={shapeY - 66} width="212" height="44" rx="12" fill="var(--inst)" />
            <circle cx={shapeX + 14} cy={shapeY - 44} r="10" fill={inkOnBoard(pen.strokeColor, prefs.background, dark)} stroke="var(--on-inst)" strokeWidth="1.5" />
            <circle cx={shapeX + 54} cy={shapeY - 44} r="10" fill={pen.backgroundColor} stroke="var(--on-inst)" strokeWidth="1.5" />
            <path d={`M${shapeX + 82} ${shapeY - 44}h24`} stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <Icon name="duplicate" x={shapeX + 124} y={shapeY - 54} />
            <Icon name="sliders" x={shapeX + 164} y={shapeY - 54} />
          </g>
        )}
        {prefs.properties === "hidden" && <Tab x={SCREEN_W - 20} y={SCREEN_H / 2 - 28} w={20} h={56} icon="back" />}

        {prefs.toolbar === "hidden" ? (
          <Tab x={SCREEN_W / 2 - 28} y={SCREEN_H - 20} w={56} h={20} icon="moveUp" />
        ) : (
          <g>
            <rect x={starts[0] - 4} y={trayY} width={trayW} height={trayH} rx="12" fill="var(--inst)" />
            {tools.map((t, i) => {
              const on = t.slot === "select";
              const [x, y] = [starts[i] + t.width / 2 - 10, trayY + (dock.labels ? 9 : 16)];
              return (
                <g key={t.slot} color={on ? "var(--on-cobalt)" : "var(--on-inst)"}>
                  {t.rule && <path d={`M${starts[i] - 6.5} ${trayY + 14}V${trayY + trayH - 14}`} stroke="var(--inst-rule)" />}
                  {on && <rect x={starts[i]} y={trayY + 4} width={t.width} height={trayH - 8} rx="8" fill="var(--cobalt)" />}
                  {t.slot === "shapes" ? (
                    <g transform={`translate(${x} ${y})`}>
                      <ShapePicture def={first} size={20} />
                    </g>
                  ) : (
                    <Icon name={t.slot === "more" ? "more" : t.slot === "library" ? "library" : TOOL[t.slot].icon} x={x} y={y} />
                  )}
                  {dock.labels && (
                    <text x={x + 10} y={y + 36} textAnchor="middle" fontSize="13" fill="currentColor">
                      {t.label}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        )}
      </svg>
    </div>
  );
}

/** What is left at the edge of something put away, to bring it back. */
function Tab({ x, y, w, h, icon }: { x: number; y: number; w: number; h: number; icon: "back" | "moveUp" }) {
  return (
    <g color="var(--on-inst)">
      <rect x={x} y={y} width={w} height={h} rx="6" fill="var(--inst)" />
      <Icon name={icon} size={16} x={x + w / 2 - 8} y={y + h / 2 - 8} />
    </g>
  );
}
