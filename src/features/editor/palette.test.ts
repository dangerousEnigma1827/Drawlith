import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { expect, test } from "vitest";
import { DEFAULT_PALETTE, huesOf, PALETTES, readPalette, recolour, swaps } from "./palette";

const [, harbour, chalk] = PALETTES;
const el = (o: object) => ({ strokeColor: "#1b1d23", backgroundColor: "transparent", ...o }) as unknown as ExcalidrawElement;

test("colours of the old palette become the same place in the new one, with their see-through", () => {
  const map = swaps(harbour, [null]);
  const e = recolour(el({ backgroundColor: "#1971c259", customData: { drawlithFx: { gradient: { stops: ["#e03131", "#123456"] } }, drawlithRich: { text: "#e03131" } } }), map)!;
  expect(e.strokeColor).toBe("#1b1d23");
  expect(e.backgroundColor).toBe(`${harbour.colors[5]}59`);
  expect(e.customData).toEqual({ drawlithFx: { gradient: { stops: [harbour.colors[0], "#123456"] } }, drawlithRich: { text: "#e03131" } });
  expect(recolour(el({ backgroundColor: "#123456" }), map)).toBeNull();
});

test("there and back gives the same colours, also after an undo left colours of another palette", () => {
  const pale = huesOf(null)[6].shades[0];
  const there = recolour(el({ backgroundColor: pale }), swaps(harbour, [null]))!;
  expect(recolour(there, swaps(DEFAULT_PALETTE, [harbour]))!.backgroundColor).toBe(pale);
  // The board says Chalk, but the drawing was put back to Harbour.
  expect(recolour(there, swaps(DEFAULT_PALETTE, [chalk, ...PALETTES]))!.backgroundColor).toBe(pale);
});

test("only a real palette is read", () => {
  expect(readPalette({ name: "x", colors: ["red"] })).toBeNull();
  expect(readPalette(harbour)).toEqual(harbour);
});
