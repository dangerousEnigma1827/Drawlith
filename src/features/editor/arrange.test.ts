import { expect, test } from "vitest";
import { gapOf, spaceOut, tidyUp, type Box, type Move } from "./arrange";

const box = (id: string, x: number, y: number, w = 100, h = 50): Box => ({ id, x, y, w, h });
const after = (boxes: Box[], moves: Move[]) => {
  const by = new Map(moves.map((m) => [m.id, m]));
  return boxes.map((b) => ({ ...b, x: b.x + (by.get(b.id)?.dx ?? 0), y: b.y + (by.get(b.id)?.dy ?? 0) }));
};
const at = (boxes: Box[]) => Object.fromEntries(boxes.map((b) => [b.id, [b.x, b.y]]));

test("a row has a gap across and none down; a column the other way round", () => {
  const row = [box("a", 0, 0), box("b", 140, 10), box("c", 280, 0)];
  expect(gapOf(row, "x")).toBe(40);
  expect(gapOf(row, "y")).toBeUndefined();
  expect(gapOf([box("a", 0, 0), box("b", 0, 80), box("c", 0, 200)], "y")).toBeNull();
});

test("an exact gap keeps the first item and everyone's height on the board", () => {
  const row = [box("c", 500, 0), box("a", 0, 0), box("b", 90, 10)];
  expect(at(after(row, spaceOut(row, "x", 24)))).toEqual({ a: [0, 0], b: [124, 10], c: [248, 0] });
});

test("a grid keeps its columns when its gap changes", () => {
  const grid = [box("a", 0, 0, 60), box("b", 150, 0), box("c", 0, 100, 100), box("d", 150, 100)];
  expect(at(after(grid, spaceOut(grid, "x", 10)))).toEqual({ a: [0, 0], b: [110, 0], c: [0, 100], d: [110, 100] });
  expect(at(after(grid, spaceOut(grid, "y", 10)))).toEqual({ a: [0, 0], b: [150, 0], c: [0, 60], d: [150, 60] });
});

test("tidy up straightens a rough grid in reading order", () => {
  const rough = [box("d", 135, 96), box("a", 3, 0), box("b", 130, 12), box("c", 0, 90)];
  const tidy = after(rough, tidyUp(rough));
  expect(at(tidy)).toEqual({ a: [0, 0], b: [127, 0], c: [0, 78], d: [127, 78] });
  // Tidying twice changes nothing more.
  expect(tidyUp(tidy)).toEqual([]);
});

test("a pile is pulled apart with the default gap", () => {
  const pile = [box("a", 0, 0), box("b", 10, 5), box("c", 20, 0)];
  const tidy = after(pile, tidyUp(pile));
  expect(gapOf(tidy, "x")).toBe(24);
});
