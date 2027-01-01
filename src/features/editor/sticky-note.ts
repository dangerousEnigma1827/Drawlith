import { CaptureUpdateAction, convertToExcalidrawElements, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { SHADOW_DROP, type Fit } from "./autosize";
import { DEFAULT_PEN } from "./editor-ui";

const SIZE = 224;
const INK = "#1e1e1e";

/**
 * Note paper, from the same palette as the canvas's own fills so notes sit with everything else.
 * `fold` is kept for notes made before the redesign, whose folded corner still recolours.
 */
export const NOTE_COLORS = [
  { name: "Yellow", paper: "#ffec99", fold: "#fcc419" },
  { name: "Pink", paper: "#fcc2d7", fold: "#f06595" },
  { name: "Blue", paper: "#a5d8ff", fold: "#4dabf7" },
  { name: "Green", paper: "#b2f2bb", fold: "#51cf66" },
  { name: "Orange", paper: "#ffd8a8", fold: "#ff922b" },
  { name: "Violet", paper: "#d0bfff", fold: "#9775fa" },
] as const;
type NoteColor = (typeof NOTE_COLORS)[number];

type Part = "note" | "fold" | "shadow";
const partOf = (e: ExcalidrawElement) => (e.customData as { drawlithNote?: Part } | undefined)?.drawlithNote;

/** A note keeps its width and grows downwards as you write; it never gets smaller than a square. */
export const NOTE_FIT: Fit = { minW: SIZE, minH: SIZE, maxW: SIZE };

/**
 * A sticky note: a square of note paper with a faint contact shadow (no curl, no fold), written
 * from the top left. Sheet and shadow are one group; the shadow follows the sheet as it grows.
 */
export function insertStickyNote(api: ExcalidrawImperativeAPI, color: NoteColor = NOTE_COLORS[0]) {
  const { x, y } = freeSpot(api, SIZE, SIZE + SHADOW_DROP);
  const flat = { strokeColor: "transparent", fillStyle: "solid", strokeWidth: 1, roughness: 0, roundness: { type: 3, value: 6 } } as const;
  const created = convertToExcalidrawElements([
    { type: "rectangle", x, y: y + SHADOW_DROP, width: SIZE, height: SIZE, backgroundColor: INK, opacity: 14, ...flat },
    {
      type: "rectangle",
      x,
      y,
      width: SIZE,
      height: SIZE,
      backgroundColor: color.paper,
      ...flat,
      customData: { drawlithFit: NOTE_FIT },
      label: { text: " ", fontSize: 20, fontFamily: DEFAULT_PEN.fontFamily, textAlign: "left", verticalAlign: "top", strokeColor: INK },
    },
  ] as never);
  const group = crypto.randomUUID();
  const elements = created.map((e) => {
    const p: Part | undefined = e.type !== "rectangle" ? undefined : e.boundElements?.length ? "note" : "shadow";
    return { ...e, groupIds: [group], ...(p ? { customData: { ...e.customData, drawlithNote: p } } : {}) };
  }) as ExcalidrawElement[];
  const note = elements.find((e) => partOf(e) === "note")!;
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), ...elements],
    appState: { selectedElementIds: { [note.id]: true }, selectedGroupIds: {}, editingGroupId: group } as never,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  return note;
}

/** The note the selection is, if it is exactly one note (all of its parts, or just its sheet). */
export function selectedNote(selected: readonly ExcalidrawElement[]) {
  const note = selected.find((e) => partOf(e) === "note");
  if (!note) return null;
  const group = note.groupIds[0];
  if (!selected.every((e) => e.groupIds[0] === group)) return null;
  const color = NOTE_COLORS.find((c) => c.paper === note.backgroundColor) ?? null;
  return { note, group, color };
}

/** True for a note's shadow or fold: parts that should not be styled on their own. */
export const isNoteDecoration = (e: ExcalidrawElement) => partOf(e) === "fold" || partOf(e) === "shadow";
export { isNoteSheet } from "./containers";

/** Changes the paper and fold of these notes, given by their groups, together. */
export function recolorNotes(api: ExcalidrawImperativeAPI, groups: readonly string[], color: NoteColor) {
  const elements = api.getSceneElementsIncludingDeleted().map((e) => {
    if (!groups.includes(e.groupIds[0])) return e;
    const part = partOf(e);
    if (part === "note") return newElementWith(e, { backgroundColor: color.paper });
    if (part === "fold") return newElementWith(e, { backgroundColor: color.fold });
    return e;
  });
  api.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
}

/**
 * Where a new w×h item goes: the middle of the view, or the nearest place beside it (right,
 * then below) that doesn't cover anything already on the board. Scrolls there if it's off-screen.
 */
export function freeSpot(api: ExcalidrawImperativeAPI, w: number, h: number) {
  const { scrollX, scrollY, zoom, width, height } = api.getAppState();
  const cx = width / 2 / zoom.value - scrollX - w / 2;
  const cy = height / 2 / zoom.value - scrollY - h / 2;
  const boxes = api.getSceneElements().map((e) => [e.x, e.y, e.x + e.width, e.y + e.height]);
  const gap = 32;
  const free = (x: number, y: number) => !boxes.some(([l, t, r, b]) => x < r + gap && x + w + gap > l && y < b + gap && y + h + gap > t);
  for (let ring = 0; ring < 12; ring++)
    for (const [dx, dy] of [
      [ring, 0],
      [0, ring],
      [ring, ring],
      [-ring, 0],
      [0, -ring],
    ]) {
      const x = cx + dx * (w + gap);
      const y = cy + dy * (h + gap);
      if (!free(x, y)) continue;
      const vw = width / zoom.value;
      const vh = height / zoom.value;
      if (x < -scrollX || y < -scrollY || x + w > vw - scrollX || y + h > vh - scrollY)
        api.updateScene({ appState: { scrollX: -(x + w / 2 - vw / 2), scrollY: -(y + h / 2 - vh / 2) } as never });
      return { x, y };
    }
  // shortcut: a very full view falls back to the middle, overlapping; good enough for hand-made boards.
  return { x: cx, y: cy };
}

/** A text box hugs what you write: one line tall and 240 wide to start, wrapping at 560. */
const TEXT_BOX_FIT: Fit = { minW: 240, minH: 0, maxW: 560 };

/** A text box: a quiet bordered box to write in, which grows and shrinks with its texts (see containers.ts). */
export function insertTextBox(api: ExcalidrawImperativeAPI) {
  const { x, y } = freeSpot(api, 240, 54);
  const [box, ...rest] = convertToExcalidrawElements([
    {
      type: "rectangle",
      x,
      y,
      width: 240,
      height: 54,
      // See-through by default: a text box is about its words; fill and border are one click away.
      backgroundColor: "transparent",
      strokeColor: "#ced4da",
      fillStyle: "solid",
      strokeWidth: 1,
      roughness: 0,
      roundness: { type: 3, value: 8 },
      customData: { drawlithTextBox: true, drawlithFit: TEXT_BOX_FIT },
      label: { text: " ", fontSize: 20, fontFamily: DEFAULT_PEN.fontFamily, textAlign: "left", verticalAlign: "top", strokeColor: INK },
    },
  ] as never);
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), box, ...rest],
    appState: { selectedElementIds: { [box.id]: true } } as never,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  return box;
}
