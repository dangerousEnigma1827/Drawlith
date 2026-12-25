import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { expect, test, vi } from "vitest";
import type { Engine } from "./engine";
import { hideLayer, layersOf, renameLayer, reorder } from "./layers";

vi.mock("@excalidraw/excalidraw", () => ({ CaptureUpdateAction: {}, mutateElement: Object.assign }));
vi.mock("./geometry", () => ({ commit: () => {} }));

const el = (id: string, o: object = {}) => ({ id, type: "rectangle", x: 0, y: 0, width: 10, height: 10, groupIds: [], frameId: null, locked: false, isDeleted: false, boundElements: null, ...o }) as unknown as ExcalidrawElement;
const engineOf = (els: ExcalidrawElement[]) => ({ api: { getSceneElementsIncludingDeleted: () => els, getAppState: () => ({ selectedElementIds: {} }), updateScene: () => {} } }) as unknown as Engine;

const board = () => [
  el("a"),
  el("t", { type: "text", containerId: "a", originalText: "Hello\nthere", text: "Hello" }),
  el("c", { frameId: "f", x: 30, y: 40 }),
  el("f", { type: "frame", name: "Slide", x: 20, y: 20 }),
  el("g1", { groupIds: ["in", "out"] }),
  el("g2", { groupIds: ["in", "out"] }),
  el("g3", { groupIds: ["out"] }),
  el("sh", { groupIds: ["n"], customData: { drawlithNote: "shadow" } }),
  el("no", { groupIds: ["n"], customData: { drawlithNote: "note" } }),
];

test("rows are what you would pick up, topmost first", () => {
  const rows = layersOf(board());
  expect(rows.map((r) => [r.name, r.ids])).toEqual([
    ["Sticky note", ["sh", "no"]],
    ["Group", ["g3", "g1", "g2"].sort((a, b) => (a === "g3" ? -1 : b === "g3" ? 1 : b.localeCompare(a)))],
    ["Slide", ["c", "f"]],
    ["Hello there", ["a", "t"]],
  ]);
  expect(rows[0].children).toEqual([]);
  expect(rows[1].children.map((c) => c.id)).toEqual(["g3", "in"]);
  expect(rows[1].children[1].canHide).toBe(false);
});

test("a moved row lands whole, just above or below another", () => {
  const ids = (above: boolean) => reorder(board(), new Set(["a", "t"]), new Set(["c", "f"]), above).map((e) => e.id).join(" ");
  expect(ids(true)).toBe("c f a t g1 g2 g3 sh no");
  expect(ids(false)).toBe("a t c f g1 g2 g3 sh no");
});

test("something hidden in a frame comes back where it was in the frame, and only when it was the one hidden", () => {
  const els = board();
  const engine = engineOf(els);
  const row = (id: string) => layersOf(els).flatMap((r) => [r, ...r.children]).find((r) => r.id === id)!;
  hideLayer(engine, row("c"), true);
  expect(row("c").hidden).toBe(true);
  expect(row("f").hidden).toBe(false);
  els[3] = { ...els[3], x: 120 } as ExcalidrawElement;
  hideLayer(engine, row("f"), true);
  hideLayer(engine, row("f"), false);
  expect([row("f").hidden, row("c").hidden]).toEqual([false, true]);
  hideLayer(engine, row("c"), false);
  expect([els[2].x, els[2].y, els[2].customData]).toEqual([130, 40, {}]);
});

test("a group's name survives being copied with new group ids", () => {
  const els = board();
  renameLayer(engineOf(els), layersOf(els)[1], "Login flow");
  const copy = els.map((e) => ({ ...e, groupIds: e.groupIds.map((g) => `${g}2`) }) as ExcalidrawElement);
  expect(layersOf(copy)[1].name).toBe("Login flow");
});
