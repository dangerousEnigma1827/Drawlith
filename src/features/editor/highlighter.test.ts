import { describe, expect, it, vi } from "vitest";

vi.mock("@excalidraw/excalidraw", () => ({ newElementWith: (e: object, patch: object) => ({ ...e, ...patch }) }));
const { resizeHighlights, sizeOf, tagStroke } = await import("./highlighter");

const el = (o: object) => ({ id: "a", type: "freedraw", strokeWidth: 5, points: [[0, 0], [5, 2], [9, 4]], pressures: [0.1, 0.9], simulatePressure: true, customData: undefined, ...o }) as never;

describe("highlighter", () => {
  it("draws a stroke at one width, and marks it", () => {
    const stroke = el({});
    tagStroke(stroke);
    expect(stroke).toMatchObject({ simulatePressure: false, pressures: [0.5, 0.5, 0.5], customData: { drawlithHighlight: true } });
  });
  it("leaves other kinds of element alone", () => {
    const rect = el({ type: "rectangle" });
    tagStroke(rect);
    expect(rect).toMatchObject({ customData: undefined });
  });
  it("sizes freehand and straight strokes each in their own unit", () => {
    const free = el({ customData: { drawlithHighlight: true } });
    const line = el({ id: "b", type: "line", strokeWidth: 15, customData: { drawlithHighlight: true } });
    const plain = el({ id: "c" });
    expect([sizeOf(free), sizeOf(line)]).toEqual(["medium", "medium"]);
    const out = resizeHighlights([free, line, plain], { a: true, b: true, c: true }, "thick");
    expect(out.map((e) => e.strokeWidth)).toEqual([8, 24, 5]);
  });
});
