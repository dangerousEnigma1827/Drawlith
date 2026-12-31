import { expect, test } from "vitest";
import type { ExcalidrawLinearElement } from "@excalidraw/excalidraw/element/types";
import { lean, snapLine, snapTurn } from "./line-snap";

const line = (points: number[][], more = {}) => ({ type: "line", angle: 0, points, ...more }) as unknown as ExcalidrawLinearElement;
const keys = { shiftKey: false, ctrlKey: false, metaKey: false };
const app = { state: { zoom: { value: 1 }, multiElement: null }, getEffectiveGridSize: () => null };

test("a vector near a 45° line lands on it, and is free beyond", () => {
  expect(lean(100, 3, 7)).toEqual([100, 0]);
  expect(lean(-3, -100, 7)).toEqual([0, -100]);
  const [x, y] = lean(-100, 104, 7)!;
  expect(x).toBeCloseTo(-102);
  expect(y).toBeCloseTo(102);
  // Too many degrees on a short line, too many pixels on a long one.
  expect(lean(100, 9, 20)).toBeUndefined();
  expect(lean(1000, 9, 7)).toBeUndefined();
});

test("ends snap; bends, elbows, closing paths, the grid and Ctrl do not", () => {
  const two = line([[0, 0], [90, 0]]);
  expect(snapLine(two, 1, [100, 3], keys, app)).toEqual([100, 0]);
  expect(snapLine(two, 1, [100, 3], { ...keys, ctrlKey: true }, app)).toBeUndefined();
  expect(snapLine(two, 1, [100, 3], keys, { ...app, getEffectiveGridSize: () => 20 })).toBeUndefined();
  expect(snapLine(line([[0, 0], [90, 0]], { elbowed: true }), 1, [100, 3], keys, app)).toBeUndefined();
  const path = line([[0, 0], [100, 0], [100, 100], [50, 50]]);
  expect(snapLine(path, 1, [100, 3], keys, app)).toBeUndefined();
  expect(snapLine(path, 3, [2, 1], keys, app)).toBeUndefined();
});

test("a turned line stops where it points level, upright or diagonal", () => {
  const slope = (10 * Math.PI) / 180;
  const slanted = line([[0, 0], [100 * Math.cos(slope), 100 * Math.sin(slope)]]);
  expect(snapTurn(slanted, -slope + 0.02)).toBeCloseTo(-slope);
  expect(snapTurn(slanted, 0)).toBeUndefined();
  // A path or a shape has no one direction: it stops at its own angles.
  expect(snapTurn(line([[0, 0], [50, 10], [90, 0]]), 0.02)).toBeCloseTo(0);
  expect(snapTurn({ ...slanted, type: "rectangle" } as never, 0.01)).toBeUndefined();
});
