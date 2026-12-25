import { expect, test } from "vitest";
import { gradientLine, pictureMatrix, reach, rgba, shapePath, withFx } from "./effects";

test("a gradient's ends reach the corners at any angle", () => {
  const box = { x: 0, y: 0, w: 200, h: 100 };
  expect(gradientLine({ kind: "linear", angle: 0, stops: [] }, box)).toMatchObject({ x1: 0, y1: 50, x2: 200, y2: 50 });
  const down = gradientLine({ kind: "linear", angle: 90, stops: [] }, box);
  expect(down.y1).toBeCloseTo(0);
  expect(down.y2).toBeCloseTo(100);
});

test("changing one effect leaves the others and any other custom data", () => {
  const e = { customData: { drawlithName: "Card", drawlithFx: { line: "long", shadow: { x: 0 } } } } as never;
  expect(withFx(e, { line: undefined })).toEqual({ drawlithName: "Card", drawlithFx: { shadow: { x: 0 } } });
  expect(withFx(e, { line: undefined, shadow: undefined })).toEqual({ drawlithName: "Card" });
});

test("picture adjustments: none is no matrix, mono makes every channel the same", () => {
  expect(pictureMatrix({})).toBeNull();
  expect(pictureMatrix({ brightness: 0 })).toBeNull();
  const m = pictureMatrix({ mono: 100 })!;
  expect(m.slice(0, 3)).toEqual(m.slice(5, 8));
  const out = (r: number, g: number, b: number) => m[0] * r + m[1] * g + m[2] * b + m[4];
  expect(out(1, 1, 1)).toBeCloseTo(1);
});

test("shadows know how far they reach, colours take an opacity, shapes close", () => {
  expect(reach({ x: 0, y: 8, blur: 20, color: "#000000", opacity: 20 })).toBe(32);
  expect(rgba("#102030", 50)).toBe("rgba(16, 32, 48, 0.5)");
  for (const s of ["circle", "pill", "diamond", "hexagon", "star", "heart", "arch", "blob"] as const) expect(shapePath(s, 120, 80)).toMatch(/^M.*Z$/);
});
