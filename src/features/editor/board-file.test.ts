import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { expect, it, vi } from "vitest";
import { fileElements, selectedForFile, settingsInFile } from "./board-file";
import { PALETTES } from "./palette";

vi.mock("@excalidraw/excalidraw", () => ({}));

const el = (id: string, props: object = {}) => ({ id, type: "rectangle", isDeleted: false, frameId: null, ...props }) as unknown as ExcalidrawElement;
const hidden = { customData: { drawlithHide: { by: "x" } } };
const ids = (l: readonly ExcalidrawElement[]) => l.map((e) => e.id).join("");

it("a board file holds hidden layers, and not what was deleted", () => {
  expect(ids(fileElements([el("a"), el("b", hidden), el("c", { isDeleted: true })]))).toBe("ab");
});

it("a frame's file holds what is hidden in the frame", () => {
  const all = [el("f", { type: "frame" }), el("a", { frameId: "f" }), el("b", { frameId: "f", ...hidden }), el("c")];
  expect(ids(selectedForFile(all, { f: true }))).toBe("fab");
});

it("reads the settings of a file of ours, and none of another app's or a broken one's", () => {
  const settings = { gridSize: 40, gridStep: 5, gridModeEnabled: true, snapToGrid: true, palette: PALETTES[1] };
  expect(settingsInFile(JSON.stringify({ type: "excalidraw", drawlith: settings }))).toEqual(settings);
  expect(settingsInFile(JSON.stringify({ type: "excalidraw", appState: { gridSize: 40 } }))).toEqual({});
  expect(settingsInFile(JSON.stringify({ drawlith: { gridSize: -1, snapToGrid: "yes", palette: 3 } }))).toEqual({ palette: null });
  expect(settingsInFile("\u0089PNG")).toEqual({});
});
