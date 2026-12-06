import { CaptureUpdateAction, convertToExcalidrawElements, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

const SIZE = 200;
const FOLD = 26;

/** Note papers: the sheet and the darker underside shown by its folded corner. */
export const NOTE_COLORS = [
  { name: "Yellow", paper: "#ffe58a", fold: "#f2c94c" },
  { name: "Pink", paper: "#ffc9de", fold: "#f59ab9" },
  { name: "Blue", paper: "#c6e2ff", fold: "#8fc1f5" },
  { name: "Green", paper: "#c9f0cf", fold: "#8fd69b" },
  { name: "Orange", paper: "#ffd5a8", fold: "#f7b06b" },
  { name: "Violet", paper: "#e2d6ff", fold: "#bba4f7" },
] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

type Part = "note" | "fold" | "shadow";
const partOf = (e: ExcalidrawElement) => (e.customData as { drawlithNote?: Part } | undefined)?.drawlithNote;

/**
 * A sticky note: a sheet of note paper lifted off the board (a soft shadow) with a folded corner,
 * and a text label written from the top left. The three parts are one group.
 */
export function insertStickyNote(api: ExcalidrawImperativeAPI, color: NoteColor = NOTE_COLORS[0]) {
  const { x, y } = freeSpot(api, SIZE + 6, SIZE + 6);
  const flat = { strokeColor: "transparent", fillStyle: "solid", strokeWidth: 1, roughness: 0 } as const;
  const created = convertToExcalidrawElements([
    { type: "rectangle", x: x + 3, y: y + 6, width: SIZE, height: SIZE, backgroundColor: "#1b1d23", opacity: 12, roundness: { type: 3 }, ...flat },
    {
      type: "rectangle",
      x,
      y,
      width: SIZE,
      height: SIZE,
      backgroundColor: color.paper,
      roundness: { type: 3 },
      ...flat,
      label: { text: " ", fontSize: 20, fontFamily: 6, textAlign: "left", verticalAlign: "top", strokeColor: "#1b1d23" },
    },
    {
      type: "line",
      x: x + SIZE - FOLD,
      y: y + SIZE,
      backgroundColor: color.fold,
      ...flat,
      points: [
        [0, 0],
        [FOLD, -FOLD],
        [0, -FOLD],
        [0, 0],
      ],
    },
  ] as never);
  const group = crypto.randomUUID();
  const part = (e: ExcalidrawElement): Part | undefined =>
    e.type === "line" ? "fold" : e.type !== "rectangle" ? undefined : e.boundElements?.length ? "note" : "shadow";
  const elements = created.map((e) => {
    const p = part(e);
    return { ...e, groupIds: [group], ...(p ? { customData: { drawlithNote: p } } : {}) };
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
export const isNoteSheet = (e: ExcalidrawElement) => partOf(e) === "note";

/** Changes a note's paper and fold together. */
export function recolorNote(api: ExcalidrawImperativeAPI, group: string, color: NoteColor) {
  const elements = api.getSceneElementsIncludingDeleted().map((e) => {
    if (e.groupIds[0] !== group) return e;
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

/**
 * A text box: a bordered box you write in. Its height follows the text as you type (the engine
 * grows a shape to fit its label); drag its sides to change the width.
 */
export function insertTextBox(api: ExcalidrawImperativeAPI) {
  const { x, y } = freeSpot(api, 320, 64);
  const [box, ...rest] = convertToExcalidrawElements([
    {
      type: "rectangle",
      x,
      y,
      width: 320,
      height: 64,
      backgroundColor: "#ffffff",
      strokeColor: "#adb5bd",
      fillStyle: "solid",
      strokeWidth: 1,
      roughness: 0,
      roundness: { type: 3 },
      customData: { drawlithTextBox: true },
      label: { text: " ", fontSize: 20, fontFamily: 6, textAlign: "left", verticalAlign: "top", strokeColor: "#1b1d23" },
    },
  ] as never);
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), box, ...rest],
    appState: { selectedElementIds: { [box.id]: true } } as never,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  return box;
}
