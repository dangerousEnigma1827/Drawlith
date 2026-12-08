import { newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState } from "@excalidraw/excalidraw/types";

/**
 * The highlighter: a translucent marker. Freehand strokes are the engine's own freehand drawing at a
 * constant width (no simulated pressure); straight strokes are lines. Both are tagged
 * `customData.drawlithHighlight`, so they keep everything elements have (undo, erase, select, copy,
 * sync, export) and the panel shows marker controls for them. A stroke is one shape, so crossing
 * itself never darkens it.
 */

export const HIGHLIGHT_COLORS = [
  ["#ffd43b", "Yellow"],
  ["#69db7c", "Green"],
  ["#f783ac", "Pink"],
  ["#74c0fc", "Blue"],
  ["#ffa94d", "Orange"],
] as const;

/** Freehand width is the engine's strokeWidth (drawn about 3× wider); a line's is in pixels. */
export const HIGHLIGHT_SIZES = {
  thin: { label: "Thin", freedraw: 3, line: 9 },
  medium: { label: "Medium", freedraw: 5, line: 15 },
  thick: { label: "Thick", freedraw: 8, line: 24 },
} as const;
export type HighlightSize = keyof typeof HIGHLIGHT_SIZES;

export type Highlighter = { color: string; size: HighlightSize; opacity: number; straight: boolean };
export const DEFAULT_HIGHLIGHTER: Highlighter = { color: "#ffd43b", size: "medium", opacity: 45, straight: false };

const KEY = "drawlith:highlighter";
export function readHighlighter(): Highlighter {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Highlighter>;
    return { ...DEFAULT_HIGHLIGHTER, ...saved, size: saved.size && saved.size in HIGHLIGHT_SIZES ? saved.size : DEFAULT_HIGHLIGHTER.size };
  } catch {
    return DEFAULT_HIGHLIGHTER;
  }
}
export const saveHighlighter = (h: Highlighter) => localStorage.setItem(KEY, JSON.stringify(h));

/** The engine's next-stroke style for the highlighter. */
export function highlighterAppState(h: Highlighter): Partial<AppState> {
  return {
    currentItemStrokeColor: h.color,
    currentItemStrokeWidth: HIGHLIGHT_SIZES[h.size][h.straight ? "line" : "freedraw"],
    currentItemOpacity: h.opacity,
    currentItemRoughness: 0,
    currentItemStrokeStyle: "solid",
    currentItemBackgroundColor: "transparent",
    currentItemRoundness: "round",
    currentItemStartArrowhead: null,
    currentItemEndArrowhead: null,
  } as Partial<AppState>;
}

export const isHighlight = (e: ExcalidrawElement) => !!(e.customData as { drawlithHighlight?: boolean } | undefined)?.drawlithHighlight;

export function sizeOf(e: ExcalidrawElement): HighlightSize | undefined {
  const kind = e.type === "line" ? "line" : "freedraw";
  return (Object.keys(HIGHLIGHT_SIZES) as HighlightSize[]).find((k) => HIGHLIGHT_SIZES[k][kind] === e.strokeWidth);
}

/** Sets the width of the selected highlights, each in its own unit. */
export function resizeHighlights(elements: readonly ExcalidrawElement[], ids: Readonly<Record<string, boolean>>, size: HighlightSize) {
  return elements.map((e) =>
    ids[e.id] && isHighlight(e) ? newElementWith(e, { strokeWidth: HIGHLIGHT_SIZES[size][e.type === "line" ? "line" : "freedraw"] }) : e,
  );
}

/**
 * Marks the stroke being drawn as a highlight, at one width all along: a marker has no pressure, so
 * every point gets the same. It is the engine's own object, which bumps its version with every
 * point, so the mark travels with it. Called on every change while drawing.
 */
export function tagStroke(fresh: ExcalidrawElement | null | undefined) {
  if (!fresh || (fresh.type !== "freedraw" && fresh.type !== "line")) return;
  if (fresh.type === "freedraw") Object.assign(fresh as object, { simulatePressure: false, pressures: fresh.points.map(() => 0.5) });
  if (!isHighlight(fresh)) Object.assign(fresh as object, { customData: { ...fresh.customData, drawlithHighlight: true } });
}
