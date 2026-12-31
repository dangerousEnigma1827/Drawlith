import { DEFAULT_PREFERENCES, type Preferences, type Workspace } from "@/lib/preferences";

/**
 * Ready-made arrangements of the toolbar and favourite shapes. They change only your own interface, never
 * the board. Your own arrangement is kept when you take one, so trying them costs nothing.
 */
export type PresetId = "standard" | "notes" | "diagrams" | "maths" | "code";
export const workspaceIn = ({ toolOrder, toolHidden, toolPinned, favouriteShapes, firstShape }: Workspace): Workspace => ({ toolOrder, toolHidden, toolPinned, favouriteShapes, firstShape });
const STANDARD = workspaceIn(DEFAULT_PREFERENCES);
export const PRESETS: { id: PresetId; name: string; hint: string; set: Workspace }[] = [
  { id: "standard", name: "Standard", hint: "The toolbar as Drawlith comes.", set: STANDARD },
  {
    id: "notes",
    name: "Notes",
    hint: "Text, the highlighter and sticky notes first.",
    set: {
      toolOrder: ["select", "text", "draw", "note", "image", "lines", "shapes", "eraser", "hand", "library", "frame", "laser"],
      toolHidden: ["frame", "laser"],
      toolPinned: ["draw", "text", "note"],
      favouriteShapes: ["rectangle", "checkbox-checked", "speech", "star", "bracket"],
      firstShape: "rectangle",
    },
  },
  {
    id: "diagrams",
    name: "Diagrams",
    hint: "Shapes, arrows and frames first, with flowchart shapes as favourites.",
    set: {
      toolOrder: ["select", "shapes", "lines", "text", "frame", "note", "image", "library", "hand", "eraser", "draw", "laser"],
      toolHidden: ["laser"],
      toolPinned: ["shapes", "lines", "text", "frame"],
      favouriteShapes: ["process", "decision", "terminator", "io", "document", "database"],
      firstShape: "rectangle",
    },
  },
  {
    id: "maths",
    name: "Mathematics",
    hint: "Pen, lines and geometric shapes first.",
    set: {
      toolOrder: ["select", "draw", "lines", "shapes", "text", "eraser", "hand", "note", "image", "library", "frame", "laser"],
      toolHidden: ["frame", "laser"],
      toolPinned: ["shapes", "lines", "draw", "text", "eraser"],
      favouriteShapes: ["triangle", "right-triangle", "circle", "ellipse", "parallelogram", "trapezoid", "hexagon"],
      firstShape: "triangle",
    },
  },
  {
    id: "code",
    name: "Computer science",
    hint: "Text and code, shapes and arrows first, with shapes for algorithms and data.",
    set: {
      toolOrder: ["select", "text", "shapes", "lines", "draw", "eraser", "note", "frame", "hand", "image", "library", "laser"],
      toolHidden: ["laser"],
      toolPinned: ["shapes", "lines", "text"],
      favouriteShapes: ["process", "decision", "io", "predefined", "database", "circle"],
      firstShape: "rectangle",
    },
  },
];

// Hidden and pinned are sets: the order they were chosen in says nothing.
const same = (a: Workspace, b: Workspace) =>
  [a.toolOrder, [...a.toolHidden].sort(), [...a.toolPinned].sort(), a.favouriteShapes, a.firstShape].join("|") === [b.toolOrder, [...b.toolHidden].sort(), [...b.toolPinned].sort(), b.favouriteShapes, b.firstShape].join("|");

/** The arrangement in use: a preset, or your own. */
export const presetOf = (p: Workspace): PresetId | "own" => PRESETS.find(({ set }) => same(set, p))?.id ?? "own";

/** What taking a preset, or your own arrangement again, changes in your preferences. */
export function takeWorkspace(p: Preferences, to: PresetId | "own"): Partial<Preferences> {
  const next = to === "own" ? p.ownWorkspace : PRESETS.find((w) => w.id === to)!.set;
  if (!next || presetOf(p) === to) return {};
  return { ...next, ...(presetOf(p) === "own" ? { ownWorkspace: workspaceIn(p) } : {}) };
}

/** The toolbar as it came. Favourites go only if a preset put them there: those you chose have a reset of their own. */
export function resetToolbar(p: Preferences): Partial<Preferences> {
  const { toolOrder, toolHidden, toolPinned, favouriteShapes, firstShape } = STANDARD;
  const theirs = PRESETS.some(({ set }) => set.favouriteShapes.join() === p.favouriteShapes.join() && set.firstShape === p.firstShape);
  return { toolOrder, toolHidden, toolPinned, ...(theirs ? { favouriteShapes, firstShape } : {}) };
}
