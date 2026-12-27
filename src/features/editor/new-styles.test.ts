import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { expect, it, vi } from "vitest";
import { clean } from "@/lib/preferences";
import { createPen, kindOfTool, newStyleFrom, penFor, startsLike, styleOfElement, withNewStyle } from "./new-styles";

vi.mock("@/lib/supabase/client", () => ({ supabase: () => ({}) }));

const el = (o: object) =>
  ({ type: "rectangle", strokeColor: "#1b1d23", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 1, opacity: 100, roundness: null, ...o }) as unknown as ExcalidrawElement;
const plain = clean({});

it("something drawn with the defaults has nothing to offer, whatever it is", () => {
  const things = [
    el({}),
    el({ type: "ellipse" }),
    el({ type: "line" }),
    el({ type: "freedraw" }),
    el({ type: "arrow", roundness: { type: 2 }, startArrowhead: null, endArrowhead: "triangle" }),
    el({ type: "text", fontFamily: 5, fontSize: 20, textAlign: "left" }),
  ];
  for (const e of things) {
    const { kind, style } = styleOfElement(e)!;
    expect(startsLike(plain, kind, style), e.type).toBe(true);
  }
});

it("a red box makes new shapes red, and neither lines nor text", () => {
  const { kind, style } = styleOfElement(el({ strokeColor: "#e03131", backgroundColor: "#ffe3e3" }))!;
  const p = clean({ newStyles: withNewStyle({}, kind, newStyleFrom(kind, style)) });
  expect(startsLike(p, kind, style)).toBe(true);
  expect(p.newStyles).toMatchObject({ shape: { strokeColor: "#e03131", backgroundColor: "#ffe3e3" } });
  expect(penFor(p, kindOfTool("shape:star")).strokeColor).toBe("#e03131");
  for (const tool of ["arrow", "freedraw", "text", "selection"]) expect(penFor(p, kindOfTool(tool)).strokeColor, tool).toBe("#1b1d23");
});

it("a setting changed later leaves a saved style alone, even where they were the same", () => {
  const { kind, style } = styleOfElement(el({ strokeColor: "#e03131" }))!;
  // Saved while the setting was 2 as well.
  const p = clean({ newStyles: { [kind]: newStyleFrom(kind, style) }, strokeWidth: 4, style: "clean" });
  expect(penFor(p, "shape")).toMatchObject({ strokeColor: "#e03131", strokeWidth: 2, roughness: 1 });
  // Kinds without a style of their own follow the settings.
  expect(penFor(p, "line")).toMatchObject({ strokeWidth: 4, roughness: 0 });
  expect(penFor(clean({ ...p, newStyles: withNewStyle(p.newStyles, kind, {}) }), "shape").strokeWidth).toBe(4);
});

it("notes, text boxes, highlights and pictures have nothing to give; library shapes are shapes", () => {
  for (const customData of [{ drawlithNote: "note" }, { drawlithTextBox: true }, { drawlithHighlight: true }]) expect(styleOfElement(el({ customData }))).toBeNull();
  expect(styleOfElement(el({ type: "image" }))).toBeNull();
  expect(styleOfElement(el({ type: "line", customData: { drawlithShape: { kind: "star" } } }))!.kind).toBe("shape");
});

const red = { ...penFor(plain, "shape"), strokeColor: "#e03131" };

it("a choice for the next shape is for one shape of that tool, however fast the tools change", () => {
  const pen = createPen();
  pen.picked("rectangle");
  pen.choose("rectangle", red);
  expect(pen.with(plain, "rectangle").strokeColor).toBe("#e03131");
  // Cancelled: back to selecting. A text written now is not red, and the rectangle still is.
  expect(pen.with(plain, "selection").strokeColor).toBe("#1b1d23");
  pen.picked("rectangle");
  expect(pen.with(plain, "rectangle").strokeColor).toBe("#e03131");
  pen.made();
  expect(pen.with(plain, "rectangle").strokeColor).toBe("#1b1d23");
  // Through another drawing tool and back: gone.
  pen.choose("rectangle", red);
  for (const tool of ["arrow", "text", "rectangle"]) {
    pen.picked(tool);
    expect(pen.with(plain, tool).strokeColor, tool).toBe("#1b1d23");
  }
});

it("a text style picked for the next text goes with its tool, and stays through another choice for it", () => {
  const pen = createPen();
  const look = { opacity: 100, textFx: { background: "#fff3bf" } };
  pen.choose("text", penFor(plain, "text"), look);
  pen.choose("text", { ...penFor(plain, "text"), fontSize: 28 });
  expect(pen.look()).toBe(look);
  pen.picked("rectangle");
  expect(pen.look()).toBeUndefined();
  pen.picked("text");
  expect(pen.look()).toBeUndefined();
});

it("a preference changed on an open board is in the next shape", () => {
  const pen = createPen();
  expect(pen.with(plain, "arrow").strokeWidth).toBe(2);
  expect(pen.with(clean({ strokeWidth: 4 }), "arrow").strokeWidth).toBe(4);
});
