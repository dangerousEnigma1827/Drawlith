import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState } from "@excalidraw/excalidraw/types";
import { isHiddenLayer } from "./hidden";

/** What Drawlith's chrome shows about the editor. Rebuilt on every engine change, kept only when it differs. */
export interface EditorUi {
  key: string;
  tool: string;
  locked: boolean;
  zoom: number;
  count: number;
  selected: ExcalidrawElement[];
  /** Style applied to the next shape drawn. */
  current: Pen;
  gridOn: boolean;
  snapOn: boolean;
  penDetected: boolean;
  penMode: boolean;
  background: string;
  editingText: boolean;
  /** The group you are working inside, if any. */
  editingGroup: string | null;
  /** An arrow or line is being drawn point by point (it was started with a click, not a drag). */
  drawingPath: boolean;
  contextMenu: AppState["contextMenu"];
}

export interface Pen {
  strokeColor: string;
  backgroundColor: string;
  fillStyle: string;
  strokeWidth: number;
  strokeStyle: string;
  roughness: number;
  opacity: number;
  roundness: string;
  fontFamily: number;
  fontSize: number;
  textAlign: string;
  arrowType: string;
  startArrowhead: string | null;
  endArrowhead: string | null;
}

export function penFrom(s: AppState): Pen {
  return {
    strokeColor: s.currentItemStrokeColor,
    backgroundColor: s.currentItemBackgroundColor,
    fillStyle: s.currentItemFillStyle,
    strokeWidth: s.currentItemStrokeWidth,
    strokeStyle: s.currentItemStrokeStyle,
    roughness: s.currentItemRoughness,
    opacity: s.currentItemOpacity,
    roundness: s.currentItemRoundness,
    fontFamily: s.currentItemFontFamily,
    fontSize: s.currentItemFontSize,
    textAlign: s.currentItemTextAlign,
    arrowType: s.currentItemArrowType,
    startArrowhead: s.currentItemStartArrowhead,
    endArrowhead: s.currentItemEndArrowhead,
  };
}

/** Drawlith's drawing defaults: a lightly sketched, solid, medium line and handwritten text. Clean and rough stay one click away. */
export const DEFAULT_PEN: Pen = {
  strokeColor: "#1b1d23",
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 2,
  strokeStyle: "solid",
  roughness: 1,
  opacity: 100,
  roundness: "sharp",
  fontFamily: 5, // Excalifont, the handwritten face
  fontSize: 20,
  textAlign: "left",
  arrowType: "round",
  startArrowhead: null,
  endArrowhead: "triangle",
};

export function penToAppState(p: Pen): Partial<AppState> {
  return {
    currentItemStrokeColor: p.strokeColor,
    currentItemBackgroundColor: p.backgroundColor,
    currentItemFillStyle: p.fillStyle,
    currentItemStrokeWidth: p.strokeWidth,
    currentItemStrokeStyle: p.strokeStyle,
    currentItemRoughness: p.roughness,
    currentItemOpacity: p.opacity,
    currentItemRoundness: p.roundness,
    currentItemFontFamily: p.fontFamily,
    currentItemFontSize: p.fontSize,
    currentItemTextAlign: p.textAlign,
    currentItemArrowType: p.arrowType,
    currentItemStartArrowhead: p.startArrowhead,
    currentItemEndArrowhead: p.endArrowhead,
  } as Partial<AppState>;
}

/** What a choice in the controls is for: the selection, or the text being written (the engine then selects nothing). */
export const chosenIds = (s: AppState): Readonly<Record<string, true>> =>
  !Object.keys(s.selectedElementIds).length && s.editingTextElement ? { [s.editingTextElement.id]: true } : s.selectedElementIds;

export function readUi(elements: readonly ExcalidrawElement[], s: AppState): EditorUi {
  let count = 0;
  const selected: ExcalidrawElement[] = [];
  let selKey = "";
  const ids = chosenIds(s);
  for (const el of elements) {
    if (el.isDeleted) continue;
    count++;
    if (ids[el.id] && !isHiddenLayer(el)) {
      selected.push(el);
      selKey += `${el.id}:${el.version},`;
    }
  }
  const current = penFrom(s);
  const ui = {
    tool: s.activeTool.type,
    locked: s.activeTool.locked,
    zoom: Math.round(s.zoom.value * 100),
    count,
    current,
    gridOn: s.gridModeEnabled,
    snapOn: s.objectsSnapModeEnabled,
    penDetected: s.penDetected,
    penMode: s.penMode,
    background: s.viewBackgroundColor,
    editingText: !!s.editingTextElement,
    editingGroup: s.editingGroupId,
    drawingPath: !!s.multiElement,
    contextMenu: s.contextMenu,
  };
  const key = JSON.stringify([ui.tool, ui.locked, ui.zoom, count, selKey, current, ui.gridOn, ui.snapOn, ui.penDetected, ui.penMode, ui.background, ui.editingText, ui.editingGroup, ui.drawingPath, !!ui.contextMenu]);
  return { ...ui, key, selected };
}

/** Where the canvas is looking, and whether the pointer is busy moving things. Changes every pan frame. */
export interface View {
  scrollX: number;
  scrollY: number;
  zoom: number;
  width: number;
  height: number;
  /** Dragging, resizing, rotating or drawing: floating controls step aside. */
  busy: boolean;
}

export function readView(s: AppState): View {
  return {
    scrollX: s.scrollX,
    scrollY: s.scrollY,
    zoom: s.zoom.value,
    width: s.width,
    height: s.height,
    busy: !!(s.selectedElementsAreBeingDragged || s.isResizing || s.isRotating || s.newElement || s.multiElement || s.selectionElement || s.cursorButton === "down"),
  };
}

/** A tiny external store so only the controls that follow the canvas re-render while panning. */
export function createViewStore() {
  let view: View = { scrollX: 0, scrollY: 0, zoom: 1, width: 0, height: 0, busy: false };
  const listeners = new Set<() => void>();
  return {
    get: () => view,
    set(next: View) {
      const same = (Object.keys(next) as (keyof View)[]).every((k) => next[k] === view[k]);
      if (same) return;
      view = next;
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}
export type ViewStore = ReturnType<typeof createViewStore>;
