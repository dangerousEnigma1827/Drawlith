import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { expect, test } from "vitest";
import { exportSelection, slidesOf } from "./frames";

const el = (id: string, x = 0, y = 0, extra: object = {}) => ({ id, type: "frame", x, y, isDeleted: false, frameId: null, ...extra }) as unknown as ExcalidrawElement;
const ids = (list: readonly ExcalidrawElement[]) => list.map((e) => e.id).join("");

test("frames read row by row, however they are stacked", () => {
  expect(ids(slidesOf([el("d", 0, 500), el("b", 900, 30), el("a", 0, 0), el("c", 1800, 10)]))).toBe("abcd");
});

test("a staircase of small steps still has one definite order", () => {
  // Each is within 40 of the next, but the last is not in the first one's row.
  const steps = [el("a", 200, 0), el("b", 100, 30), el("c", 0, 60)];
  expect(ids(slidesOf(steps))).toBe("bac");
  expect(ids(slidesOf([...steps].reverse()))).toBe("bac");
});

const shape = (id: string, extra: object = {}) => el(id, 0, 0, { type: "rectangle", ...extra });

test("one selected frame is exported as that frame, with or without its contents selected", () => {
  const board = [el("f"), shape("in", { frameId: "f" }), shape("out")];
  expect(exportSelection(board, { f: true }).frame?.id).toBe("f");
  expect(exportSelection(board, { f: true, in: true }).frame?.id).toBe("f");
});

test("a mixed selection brings the contents of its frames and the text in its shapes", () => {
  const board = [el("f"), shape("in", { frameId: "f" }), shape("s"), shape("t", { type: "text", containerId: "s" }), shape("no")];
  const { elements, frame } = exportSelection(board, { f: true, s: true });
  expect(frame).toBeNull();
  expect(elements.map((e) => e.id)).toEqual(["f", "in", "s", "t"]);
});
