import { expect, test } from "vitest";
import { arc } from "./curve";

test("the box holds the arc, at any bend", () => {
  for (const bend of [5, 30, 60, 100, -5, -30, -60, -100]) {
    const size = 40;
    const a = arc([300, 200], size, 50, bend);
    for (const [row, w] of [[0, 300], [1, 200]] as const)
      for (let s = 0; s <= w; s += 20) {
        const p = a.at(row, s);
        // The top of the letter as well as its baseline.
        for (const up of [0, size * 0.7]) {
          const [x, y] = [p.x + Math.sin(p.turn) * up, p.y - Math.cos(p.turn) * up];
          expect(x).toBeGreaterThan(-1);
          expect(x).toBeLessThan(a.w + 1);
          expect(y).toBeGreaterThan(-1);
          expect(y).toBeLessThan(a.h + 1);
        }
      }
  }
});

test("a slight bend is close to a straight line, and mirrors", () => {
  const a = arc([300], 40, 50, 4);
  expect(a.w).toBeGreaterThan(295);
  expect(a.at(0, 150).turn).toBeCloseTo(0);
  expect(a.at(0, 0).turn).toBeLessThan(0);
  expect(arc([300], 40, 50, -4).at(0, 0).turn).toBeGreaterThan(0);
});
