import { TOOL_SLOTS, type Preferences, type ToolSlot } from "@/lib/preferences";
import type { Size } from "./layout";

/**
 * How the bottom of the board is shared. The view controls and the toolbar sit in one grid, so they can
 * never lie over each other; this decides what fits, giving way in this order: the view controls stack,
 * labels go, then tools move under More. If a width below is ever wrong, the toolbar scrolls instead.
 */
type Room = {
  /** The page's width. */
  width: number;
  narrow: boolean;
  canEdit: boolean;
  /** The view controls are open, not folded. */
  open: boolean;
  density: Size;
  tools: Pick<Preferences, "toolOrder" | "toolHidden" | "toolPinned">;
};
export type Dock = {
  /** The view controls stand in a column. */
  stacked: boolean;
  labels: boolean;
  shown: ToolSlot[];
  /** Under More: the tools you hid, and those there is no room for. */
  more: ToolSlot[];
  /** A divider comes before these. */
  rules: ReadonlySet<ToolSlot | "more">;
};

// Pixels, as drawn in tool-tray.tsx and corners.tsx.
const [PAD, GAP, ICON, RULE, CHEVRON, BETWEEN] = [8, 2, 44, 9, 28, 16];
/** With a label. A family keeps room for its longest name, so picking another of it moves nothing. */
const LABELLED: Record<ToolSlot | "more", number> = { select: 60, hand: 56, shapes: 112, lines: 56, draw: 98, text: 92, note: 56, frame: 60, image: 60, eraser: 62, laser: 56, library: 68, more: 56 };
/** Undo, redo and the zoom folded; everything in a row; everything in a column. Viewers have no undo. */
const VIEW = { edit: { folded: 181, row: 350, column: 170 }, look: { folded: 94, row: 260, column: 170 } };

/** The first to leave the toolbar when it is short of room. Select stays. */
const FOLDS: ToolSlot[] = ["library", "laser", "image", "frame", "hand", "eraser", "note", "text", "lines", "draw", "shapes"];
const GROUP: Record<ToolSlot | "more", number> = { select: 0, hand: 0, shapes: 1, lines: 1, draw: 1, text: 1, note: 1, frame: 2, image: 2, eraser: 2, laser: 2, library: 3, more: 3 };

/** The first order is divided into groups; in an order of your own only More stands apart. */
function rulesOf(shown: ToolSlot[], order: ToolSlot[], narrow: boolean): Dock["rules"] {
  if (narrow) return new Set();
  if (order.join() !== TOOL_SLOTS.join()) return new Set(["more"]);
  const all = [...shown, "more" as const];
  return new Set(all.filter((s, i) => i > 0 && GROUP[s] !== GROUP[all[i - 1]]));
}

export function trayWidth(shown: ToolSlot[], labels: boolean, order: ToolSlot[], narrow: boolean) {
  const parts = [...shown, "more" as const].map((s) => (labels ? LABELLED[s] : ICON));
  parts.push(...Array<number>(rulesOf(shown, order, narrow).size).fill(RULE));
  if (!narrow) parts.push(RULE, CHEVRON);
  return PAD + parts.reduce((a, b) => a + b, 0) + (parts.length - 1) * GAP;
}

export function dockLayout({ width, narrow, canEdit, open, density, tools }: Room): Dock {
  const { toolOrder: order, toolHidden: hidden, toolPinned: pinned } = tools;
  if (!canEdit) return { stacked: false, labels: !narrow && density === "full", shown: ["hand", "laser"], more: [], rules: new Set() };
  const view = VIEW.edit;
  const dock = width - (width >= 640 ? 24 : 16);
  const beside = (controls: number) => (narrow ? dock : dock - controls - BETWEEN);
  let shown = order.filter((s) => !hidden.includes(s));
  const wide = (labels: boolean) => trayWidth(shown, labels, order, narrow);

  const labels = !narrow && density === "full" && wide(true) <= beside(open ? view.column : view.folded);
  const stacked = !narrow && open && density !== "hidden" && wide(labels) > beside(view.row);
  const room = beside(!open ? view.folded : stacked ? view.column : view.row);
  for (const s of [...FOLDS.filter((f) => !pinned.includes(f)), ...FOLDS.filter((f) => pinned.includes(f))]) {
    if (wide(labels) <= room) break;
    shown = shown.filter((x) => x !== s);
  }
  return { stacked, labels, shown, more: order.filter((s) => !shown.includes(s)), rules: rulesOf(shown, order, narrow) };
}

/** The list with some of it moved to before or after one of the others. */
export function reorder<T>(list: readonly T[], moved: ReadonlySet<unknown>, target: T, side: "before" | "after"): T[] {
  if (moved.has(target)) return [...list];
  const rest = list.filter((x) => !moved.has(x));
  const at = rest.indexOf(target) + (side === "after" ? 1 : 0);
  return [...rest.slice(0, at), ...list.filter((x) => moved.has(x)), ...rest.slice(at)];
}

/** In the list or not. */
export const toggled = <T,>(list: readonly T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
