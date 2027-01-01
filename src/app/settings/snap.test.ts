import { expect, test } from "vitest";
import { sectionAt, snapped } from "./snap";

const other = { x: 205, y: 36, w: 96, h: 56 };
const box = { x: 33, y: 31, w: 96, h: 56 };

test("with nothing on, a box stays where it is put", () => {
  expect(snapped(box, other, { grid: null, objects: false })).toEqual({ x: 33, y: 31, lineX: null, lineY: null });
});

test("the grid takes each corner to its nearest line", () => {
  expect(snapped(box, other, { grid: 20, objects: false })).toMatchObject({ x: 40, y: 40 });
});

test("objects line up within reach, and come before the grid", () => {
  expect(snapped(box, other, { grid: null, objects: true })).toEqual({ x: 33, y: 36, lineX: null, lineY: 36 });
  expect(snapped(box, other, { grid: 20, objects: true })).toMatchObject({ x: 40, y: 36 });
  expect(snapped({ ...box, y: 20 }, other, { grid: null, objects: true }).y).toBe(20);
});

test("the section being read follows the scroll, and the last counts at the end of the page", () => {
  expect(sectionAt([120, 600, 900], 130, false)).toBe(0);
  expect(sectionAt([-400, 90, 400], 130, false)).toBe(1);
  expect(sectionAt([300, 600, 900], 130, false)).toBe(0);
  expect(sectionAt([-900, -400, 300], 130, true)).toBe(2);
});
