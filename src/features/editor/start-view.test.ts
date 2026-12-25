import { expect, test } from "vitest";
import { startView, type Bounds } from "./start-view";

const screen = { width: 1000, height: 800 };
const box = (x: number, y: number, w = 100, h = 50): Bounds => [x, y, x + w, y + h];
/** Where a point of the board is on the screen (the view is always at 100%). */
const seen = (boxes: Bounds[], x: number, y: number, on: Parameters<typeof startView>[1] = screen) => {
  const v = startView(boxes, on)!;
  expect(v.zoom).toBe(1);
  return [x + v.scrollX, y + v.scrollY];
};
/** A 10 by 10 field of boxes, larger than the screen. */
const field = (x: number, y: number) => Array.from({ length: 100 }, (_, i) => box(x + (i % 10) * 300, y + Math.floor(i / 10) * 200));

test("an empty board has no start of its own", () => {
  expect(startView([], screen)).toBeNull();
  expect(startView([[NaN, 0, 1, 1]], screen)).toBeNull();
});

test("what fits on the screen is centred, wherever on the board it is", () => {
  expect(seen([box(9000, -4000, 200, 100)], 9100, -3950)).toEqual([500, 400]);
});

test("a large board starts at its upper left, not fitted", () => {
  expect(seen(field(5000, 7000), 5000, 7000)).toEqual([60, 96]);
});

test("each direction is on its own: a tall column is centred across and starts at its top", () => {
  expect(seen([box(0, 0, 200, 5000)], 100, 0)).toEqual([500, 96]);
});

test("a few things far away don't decide where it starts", () => {
  expect(seen([box(-90000, -90000), ...field(0, 0), box(0, 50000)], 0, 0)).toEqual([60, 96]);
});

test("separate places of like size all count: the upper-left one is first", () => {
  expect(seen([...field(8000, 0), ...field(0, 0)], 0, 0)).toEqual([60, 96]);
});

test("an empty corner is skipped for the first thing on the board", () => {
  expect(seen([box(0, 1500), box(1000, 1000), box(1400, 0)], 1400, 0)).toEqual([60, 96]);
});

test("starts beside an open panel", () => {
  expect(seen(field(0, 0), 0, 0, { ...screen, left: 300 })).toEqual([342, 96]);
});
