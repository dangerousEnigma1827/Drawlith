import { describe, expect, it, vi } from "vitest";

vi.mock("@excalidraw/excalidraw", () => ({ FONT_FAMILY: {}, convertToExcalidrawElements: (s: object[]) => s, newElementWith: (e: object, p: object) => ({ ...e, ...p }) }));
const { regular, roomFor, roomIn, scalePart, SHAPES, shapeById, shapeElements, withSides, keepBoxesHidden } = await import("./shapes");
const { geometryOf } = await import("./shape-defs");
const { has } = await import("./capabilities");
const takesFill = (e: never) => has(e, "fill");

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
  it("finds the room for text inside an outline", () => {
    const square = roomIn([[0, 0], [1, 0], [1, 1], [0, 1]]);
    [0, 0, 1, 1].forEach((v, i) => expect(square[i]).toBeCloseTo(v, 2));
    // The largest rectangle in a triangle is half as wide and half as high, on its base.
    const triangle = roomIn([[0.5, 0], [1, 1], [0, 1]]);
    [0.25, 0.5, 0.5, 0.5].forEach((v, i) => expect(triangle[i]).toBeCloseTo(v, 2));
  });
  it("scales an outline with its text box, keeping both around one middle", () => {
    const made = shapeElements(shapeById("hexagon")!, 10, 20, 140, 120, style) as never as { x: number; y: number; width: number; height: number; points: number[][] }[];
    const [line, box] = made.map((e) => ({ angle: 0, ...e })) as never as Parameters<typeof scalePart>[0][];
    const room = roomFor(box, [line])!;
    expect(room[0] + room[2] / 2).toBeCloseTo(0.5, 2);
    const big = scalePart(line, box, 2, 2) as never as (typeof made)[number];
    const xs = big.points.map((p) => p[0] + big.x);
    const ys = big.points.map((p) => p[1] + big.y);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map(Math.round)).toEqual([-60, 220, -40, 200]);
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
  it("has the whole library, with no shape twice", () => {
    for (const id of ["rectangle", "circle", "triangle", "diamond", "star", "pentagon", "hexagon", "octagon", "parallelogram", "trapezoid", "ellipse", "terminator", "quadrilateral", "block-arrow", "left-arrow", "up-arrow", "down-arrow", "cloud", "checkbox-checked", "checkbox-crossed", "heart"])
      expect(shapeById(id), id).toBeDefined();
    expect(new Set(SHAPES.map((s) => s.id)).size).toBe(SHAPES.length);
    expect(new Set(SHAPES.map((s) => s.label)).size).toBe(SHAPES.length);
  });
  it("draws a heart that is even on both sides, pointed below and cleft above", () => {
    const pts = geometryOf(shapeById("heart")!, 130, 118).outline.points;
    // Point i and point n - i mirror each other across the centre line.
    const n = pts.length - 1;
    for (let i = 1; i < n; i++) {
      expect(pts[i][0] + pts[n - i][0], `point ${i}`).toBeCloseTo(130, 6);
      expect(pts[i][1], `point ${i}`).toBeCloseTo(pts[n - i][1], 6);
    }
    const bottom = pts.reduce((b, p) => (p[1] > b[1] ? p : b));
    expect(bottom[0]).toBeCloseTo(65, 0);
    expect(pts[0][0]).toBeCloseTo(65, 0); // the cleft, top centre
    expect(pts[0][1]).toBeGreaterThan(10);
  });
  it("points the block arrows four ways", () => {
    expect(geometryOf(shapeById("block-arrow")!, 100, 100).outline.points).toContainEqual([100, 50]);
    expect(geometryOf(shapeById("left-arrow")!, 100, 100).outline.points).toContainEqual([0, 50]);
    expect(geometryOf(shapeById("up-arrow")!, 100, 100).outline.points).toContainEqual([50, 0]);
    expect(geometryOf(shapeById("down-arrow")!, 100, 100).outline.points).toContainEqual([50, 100]);
  });
  it("marks a checkbox with its own stroke, never with fill", () => {
    const els = shapeElements(shapeById("checkbox-checked")!, 0, 0, 80, 80, style) as never as Record<string, unknown>[];
    expect(els.map((e) => e.type)).toEqual(["line", "line", "rectangle"]);
    expect(els[1]).toMatchObject({ backgroundColor: "transparent", customData: { drawlithShapePart: true } });
    expect(els.map((e) => takesFill(e as never))).toEqual([true, false, false]);
    const crossed = shapeElements(shapeById("checkbox-crossed")!, 0, 0, 80, 80, style) as never as Record<string, unknown>[];
    expect(crossed.map((e) => e.type)).toEqual(["line", "line", "line", "rectangle"]);
  });
  it("fills shapes, never brackets or text", () => {
    expect(takesFill({ type: "rectangle" } as never)).toBe(true);
    expect(takesFill({ type: "text" } as never)).toBe(false);
    expect(takesFill({ type: "arrow" } as never)).toBe(false);
    expect(takesFill({ type: "line", points: [], customData: { drawlithShape: { kind: "bracket" } } } as never)).toBe(false);
  });
});
