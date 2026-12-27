import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { describe, expect, it, vi } from "vitest";

vi.mock("@excalidraw/excalidraw", () => ({
  FONT_FAMILY: { Nunito: 6 },
  convertToExcalidrawElements: (s: object[]) => s,
  newElementWith: (e: object, u: object) => ({ ...e, ...u }),
}));

const { bindsText, joined, middleOf, newTextIn, releaseTexts, settleWriting } = await import("./free-text");
const { SHAPES, shapeElements } = await import("./shapes");
const { paperUnder } = await import("./dark-canvas");

const el = (o: object) => ({ x: 0, y: 0, width: 200, height: 100, angle: 0, groupIds: [], isDeleted: false, boundElements: null, backgroundColor: "transparent", ...o }) as unknown as ExcalidrawElement;
const label = (o: object = {}) =>
  el({ id: "t", type: "text", containerId: "c", text: "Hi", originalText: "Hi", width: 20, height: 25, fontSize: 20, fontFamily: 6, lineHeight: 1.25, textAlign: "center", verticalAlign: "middle", autoResize: true, ...o });
const holder = (o: object = {}) => el({ id: "c", type: "rectangle", boundElements: [{ id: "a", type: "arrow" }, { id: "t", type: "text" }], ...o });
const after = (els: ExcalidrawElement[]) => {
  const swap = new Map(releaseTexts(els)?.map((e) => [e.id, e]));
  return els.map((e) => swap.get(e.id) ?? e);
};

const PEN = { currentItemStrokeColor: "#000000", currentItemBackgroundColor: "transparent", currentItemFillStyle: "solid", currentItemStrokeWidth: 2, currentItemStrokeStyle: "solid", currentItemRoughness: 1, currentItemOpacity: 100, currentItemRoundness: "sharp" } as never;

describe("letting text go", () => {
  it.each(SHAPES.filter((d) => !d.open).map((d) => [d.id, d] as const))("frees the text of a %s, but not from a group someone made", (_, def) => {
    const parts = shapeElements(def, 0, 0, 200, 150, PEN).map((e, i) => ({ ...e, id: `p${i}`, angle: 0, isDeleted: false, groupIds: [...(e.groupIds ?? []), "mine"] }) as ExcalidrawElement);
    const at = parts.findIndex((e) => (e.customData as { drawlithLabel?: boolean }).drawlithLabel);
    const box = { ...parts[at], boundElements: [{ id: "t", type: "text" }] } as unknown as ExcalidrawElement;
    const all = [...parts.with(at, box), label({ containerId: box.id, groupIds: box.groupIds })];
    const next = after(all);
    expect(next.at(-1)).toMatchObject({ containerId: null, groupIds: ["mine"], x: 0, y: 0 });
    expect(next[at].boundElements).toEqual([]);
    expect(releaseTexts(next)).toBeNull();
  });
  it("keeps arrows attached, and the lines of a wrapped text", () => {
    const [c, t] = after([holder(), label({ text: "one\ntwo", originalText: "one two" })]);
    expect(c.boundElements).toEqual([{ id: "a", type: "arrow" }]);
    expect(t).toMatchObject({ containerId: null, autoResize: false, text: "one\ntwo" });
  });
  it("leaves what is one on purpose", () => {
    const note = holder({ customData: { drawlithNote: "note" } });
    const box = holder({ customData: { drawlithTextBox: true } });
    for (const c of [note, box, holder({ type: "arrow" })]) expect(releaseTexts([c, label()])).toBeNull();
    expect(releaseTexts([holder(), label({ customData: joined(label()) })])).toBeNull();
    expect(releaseTexts([holder(), label({ customData: { drawlithPart: { c: "component", i: 1 } } })])).toBeNull();
  });
  it("does not touch a text that is being written", () => {
    expect(releaseTexts([holder(), label()], "t")).toBeNull();
  });
});

describe("writing in a shape", () => {
  const free = holder({ boundElements: null });
  it("ties nothing to a plain shape, and still does to a note or an arrow", () => {
    expect(bindsText(free)).toBe(false);
    expect(newTextIn(free, true, [free])).toEqual([]);
    const note = el({ id: "n", type: "rectangle", customData: { drawlithNote: "note" } });
    expect(newTextIn(note, true, [note])).toBeUndefined();
    expect(bindsText(el({ id: "a", type: "arrow" }))).toBe(true);
  });
  it("keeps the text in the middle, wraps it to the shape, and unwraps it", () => {
    const wide = (s: string) => s.length * 10;
    newTextIn(free, true, [free]);
    const { x, y, width } = middleOf(free, [free]);
    const words = "words that are wider than the shape is";
    const long = settleWriting([free, label({ containerId: null, text: words, originalText: words, width: 390 })], "t", wide)!;
    expect(long.autoResize).toBe(false);
    expect(long.width).toBe(width);
    expect([long.x + long.width / 2, long.y + long.height / 2]).toEqual([x, y]);
    expect(settleWriting([free, long], "t", wide)).toBeNull();
    const short = settleWriting([free, { ...long, originalText: "words" }], "t", wide)!;
    expect(short).toMatchObject({ autoResize: true, text: "words", width: 50 });
    // Once writing ends, moving the text is up to you.
    expect(settleWriting([free, short], undefined, wide)).toBeNull();
    expect(settleWriting([free, { ...short, x: 900 }], "t", wide)).toBeNull();
  });
});

it("knows the fill a free text lies on", () => {
  const t = label({ containerId: null, x: 50, y: 40 });
  const [yellow, black] = [el({ id: "y", type: "rectangle", backgroundColor: "#ffec99" }), el({ id: "b", type: "ellipse", backgroundColor: "#000000" })];
  expect(paperUnder(t as never, [yellow, t] as never)).toBe("#ffec99");
  expect(paperUnder(t as never, [yellow, black, t] as never)).toBe("#000000");
  expect(paperUnder(t as never, [t, yellow] as never)).toBeUndefined();
  expect(paperUnder(label({ x: 900 }) as never, [yellow] as never)).toBeUndefined();
});
