import { serializeAsJSON } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { BoardSettings } from "@/features/sync/board-settings";
import { exportSelection } from "./frames";
import { readPalette } from "./palette";

/** Everything a file of this board holds, hidden layers too: the engine's own list leaves those out. */
export const fileElements = (all: readonly ExcalidrawElement[]) => all.filter((e) => !e.isDeleted);

/** What is selected, as elements of a file: a frame brings what is in it, hidden or not. */
export function selectedForFile(all: readonly ExcalidrawElement[], selected: Readonly<Record<string, boolean>>) {
  const { elements, frame } = exportSelection(fileElements(all), selected);
  return frame ? elements.filter((e) => e.id === frame.id || e.frameId === frame.id) : elements;
}

/** An .excalidraw file. The format has no place for some of a board's settings: they go under a name of ours, which other apps ignore. */
export function boardFile(api: ExcalidrawImperativeAPI, elements: readonly ExcalidrawElement[], settings: BoardSettings) {
  const file = JSON.parse(serializeAsJSON(elements, api.getAppState(), api.getFiles(), "local")) as object;
  return new Blob([JSON.stringify({ ...file, drawlith: settings }, null, 2)], { type: "application/json" });
}

/** The board settings in a file Drawlith wrote; none for any other, which then changes only the drawing and its background. */
export function settingsInFile(text: string): BoardSettings {
  let raw: Record<string, unknown>;
  try {
    raw = (JSON.parse(text) as { drawlith?: Record<string, unknown> } | null)?.drawlith ?? {};
  } catch {
    return {}; // A picture with a board inside it.
  }
  const out: BoardSettings = {};
  const size = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max;
  if (size(raw.gridSize, 200)) out.gridSize = raw.gridSize;
  if (size(raw.gridStep, 100)) out.gridStep = raw.gridStep;
  if (typeof raw.gridModeEnabled === "boolean") out.gridModeEnabled = raw.gridModeEnabled;
  if (typeof raw.snapToGrid === "boolean") out.snapToGrid = raw.snapToGrid;
  if ("palette" in raw) out.palette = readPalette(raw.palette);
  return out;
}
