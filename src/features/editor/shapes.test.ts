import { describe, expect, it, vi } from "vitest";

vi.mock("@excalidraw/excalidraw", () => ({ convertToExcalidrawElements: (s: object[]) => s, newElementWith: (e: object, p: object) => ({ ...e, ...p }) }));
const { geometryOf, regular, SHAPES, shapeElements, withSides, keepBoxesHidden } = await import("./shapes");

const style = { currentItemStrokeColor: "#1b1d23", currentItemBackgroundColor: "#ffd43b", currentItemFillStyle: "solid", currentItemStrokeWidth: 2, currentItemStrokeStyle: "solid", currentItemRoughness: 1, currentItemOpacity: 100, currentItemRoundness: "sharp" } as never;

describe("shape library", () => {
  it("draws every outline inside its box, closed when it is a filled shape", () => {
    for (const def of SHAPES.filter((s) => !s.native)) {
      const { outline } = geometryOf(def, 200, 100);
      for (const [x, y] of outline.points) {
        expect(x, def.id).toBeGreaterThanOrEqual(-0.01);
        expect(x, def.id).toBeLessThanOrEqual(200.01);
        expect(y, def.id).toBeGreaterThanOrEqual(-0.01);
        expect(y, def.id).toBeLessThanOrEqual(100.01);
      }
      if (!def.open) expect(outline.points.at(-1), def.id).toEqual(outline.points[0]);
    }
  });
  it("makes regular polygons with the asked number of sides", () => {
    expect(regular(6, 100, 100)).toHaveLength(7);
    expect(regular(3, 100, 100)).toHaveLength(4);
  });
  it("groups an outline with a hidden box for its text", () => {
    const els = shapeElements(SHAPES.find((s) => s.id === "hexagon")!, 10, 20, 140, 120, style) as never as Record<string, unknown>[];
    expect(els.map((e) => e.type)).toEqual(["line", "rectangle"]);
    expect(els[0]).toMatchObject({ backgroundColor: "#ffd43b", customData: { drawlithShape: { kind: "hexagon", sides: 6 } } });
    expect(els[1]).toMatchObject({ strokeColor: "transparent", backgroundColor: "transparent", customData: { drawlithHidden: true, drawlithLabel: true } });
    expect(new Set(els.map((e) => (e.groupIds as string[])[0])).size).toBe(1);
  });
  it("keeps native shapes native", () => {
    const els = shapeElements(SHAPES.find((s) => s.id === "decision")!, 0, 0, 170, 110, style) as never as Record<string, unknown>[];
    expect(els.map((e) => e.type)).toEqual(["diamond"]);
  });
  it("changes the sides of a polygon in place", () => {
    const [line] = shapeElements(SHAPES.find((s) => s.id === "hexagon")!, 10, 20, 140, 120, style) as never as { points: number[][]; x: number; y: number; width: number; height: number }[];
    const el = { ...line, width: 140, height: 120 };
    const eight = withSides(el as never, 8) as never as { points: number[][]; customData: { drawlithShape: { sides: number } } };
    expect(eight.points).toHaveLength(9);
    expect(eight.customData.drawlithShape.sides).toBe(8);
  });
  it("keeps hidden boxes hidden after a style change", () => {
    const out = keepBoxesHidden([{ customData: { drawlithHidden: true }, strokeColor: "#e03131", backgroundColor: "transparent" }] as never);
    expect(out![0]).toMatchObject({ strokeColor: "transparent" });
    expect(keepBoxesHidden([{ strokeColor: "#e03131", backgroundColor: "#fff" }] as never)).toBeNull();
  });
});
