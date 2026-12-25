import type { ExcalidrawElement, ExcalidrawFrameLikeElement } from "@excalidraw/excalidraw/element/types";

export const isFrame = (e: ExcalidrawElement): e is ExcalidrawFrameLikeElement => e.type === "frame" || e.type === "magicframe";

/** Frames whose tops are within this many units of a row's first frame are in that row. */
const ROW = 40;

type Slide = { drawlithSlide?: number; drawlithSkip?: boolean } | undefined;
/** A frame's place in an order you chose, if you chose one. */
export const slideOf = (e: ExcalidrawElement) => (e.customData as Slide)?.drawlithSlide;
/** Left out when presenting. It is still exported. */
export const isSkipped = (e: ExcalidrawElement) => !!(e.customData as Slide)?.drawlithSkip;

/**
 * Frames in the order you chose, then any others in reading order: rows from top to bottom, each
 * from left to right. Present and PDF both use it.
 */
export function slidesOf(elements: readonly ExcalidrawElement[]): ExcalidrawFrameLikeElement[] {
  const frames = elements.filter((e): e is ExcalidrawFrameLikeElement => !e.isDeleted && isFrame(e)).sort((a, b) => a.y - b.y);
  const rows: ExcalidrawFrameLikeElement[][] = [];
  for (const f of frames) {
    const row = rows.at(-1);
    if (row && f.y - row[0].y <= ROW) row.push(f);
    else rows.push([f]);
  }
  return rows.flatMap((r) => r.sort((a, b) => a.x - b.x)).sort((a, b) => (slideOf(a) ?? Infinity) - (slideOf(b) ?? Infinity) || 0);
}

type Holder = { containerId?: string | null };

/** What exporting a selection means: a single frame is exported as itself; otherwise the selected
 * elements, the text inside them, and everything in the selected frames. */
export function exportSelection(all: readonly ExcalidrawElement[], selected: Readonly<Record<string, boolean>>) {
  const chosen = all.filter((e) => selected[e.id]);
  const frames = chosen.filter(isFrame);
  if (frames.length === 1 && chosen.every((e) => e === frames[0] || e.frameId === frames[0].id)) return { elements: all, frame: frames[0] };
  const ids = new Set(chosen.map((e) => e.id));
  for (const e of all) if (e.frameId && frames.some((f) => f.id === e.frameId)) ids.add(e.id);
  return { elements: all.filter((e) => ids.has(e.id) || ids.has((e as Holder).containerId ?? "")), frame: null };
}
