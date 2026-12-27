import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { describe, expect, it, vi } from "vitest";

vi.mock("@excalidraw/excalidraw", () => ({
  FONT_FAMILY: { Nunito: 6 },
  convertToExcalidrawElements: (s: object[]) => s,
  newElementWith: (e: { version: number }, u: object) => ({ ...e, ...u, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31), updated: Date.now() }),
}));

const { bindsText, joined, middleOf, newTextIn, releaseTexts, settleWriting } = await import("./free-text");
const { SHAPES, shapeElements } = await import("./shapes");
const { paperUnder } = await import("./dark-canvas");
const { wins } = await import("@/features/sync/merge");

const el = (o: object) => ({ x: 0, y: 0, width: 200, height: 100, angle: 0, version: 5, versionNonce: 1_000_000_000, updated: 1, groupIds: [], isDeleted: false, boundElements: null, backgroundColor: "transparent", ...o }) as unknown as ExcalidrawElement;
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
    const parts = shapeElements(def, 0, 0, 200, 150, PEN).map((e, i) => ({ ...e, id: `p${i}`, angle: 0, isDeleted: false, version: 5, versionNonce: 7, updated: 1, groupIds: [...(e.groupIds ?? []), "mine"] }) as ExcalidrawElement);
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
  it("does not touch a text that is being written, or a blank one", () => {
    expect(releaseTexts([holder(), label()], "t")).toBeNull();
    expect(releaseTexts([holder(), label({ text: " ", originalText: " " })])).toBeNull();
  });
  it("changes only the tie", () => {
    const was = label({ x: 31, y: 17, angle: 0.7, strokeColor: "#e03131", opacity: 40, frameId: "f", link: "l", customData: { drawlithFx: { text: { runs: [] } } } });
    const next = after([holder({ angle: 0.7 }), was])[1];
    expect({ ...next, containerId: "c", version: 5, versionNonce: was.versionNonce }).toEqual(was);
  });
  it("keeps a group someone made, also one around the bare parts of a library shape", () => {
    const parts = shapeElements(SHAPES.find((d) => d.id === "hexagon")!, 0, 0, 200, 150, PEN).map((e, i) => ({ ...e, id: `p${i}`, angle: 0, isDeleted: false, groupIds: ["mine"] }) as unknown as ExcalidrawElement);
    const at = parts.findIndex((e) => e.type === "rectangle");
    const all = [...parts.with(at, { ...parts[at], boundElements: [{ id: "t", type: "text" }] } as never), label({ containerId: parts[at].id, groupIds: ["mine"] }), el({ id: "other", type: "ellipse", groupIds: ["mine"] })];
    expect(after(all).find((e) => e.id === "t")).toMatchObject({ containerId: null, groupIds: ["mine"] });
    const [, t] = after([holder({ groupIds: ["inner", "outer"] }), label({ groupIds: ["inner", "outer"] })]);
    expect(t.groupIds).toEqual(["inner", "outer"]);
  });
  it("is the same revision on every device, and loses to any edit someone made", () => {
    const board = [holder(), label()];
    const [here, there] = [after(board), after(board)];
    expect(here).toEqual(there);
    for (const versionNonce of [0, 1_000_000_000, 2 ** 31 - 2 ** 20 - 1]) {
      const edited = { ...board[1], text: "Edited", originalText: "Edited", version: 6, versionNonce };
      expect(wins(edited as never, here[1] as never)).toBe(true);
      expect(wins(here[1] as never, edited as never)).toBe(false);
    }
    // From two different edits of the same version, the one that would have won still does.
    const low = after([board[0], { ...board[1], versionNonce: 5 } as never])[1];
    expect(wins(low as never, here[1] as never)).toBe(true);
  });
  it("finishes a release of which only one half came through", () => {
    const board = [holder(), label()];
    const free = after(board);
    const text = after([board[0], free[1]]);
    expect(text[0].boundElements).toEqual([{ id: "a", type: "arrow" }]);
    expect(text[1]).toBe(free[1]);
    expect(after([free[0], board[1]])[1]).toMatchObject({ containerId: null });
    // A text that isn't here (yet) is no reason to touch the shape.
    expect(releaseTexts([board[0]])).toBeNull();
  });
});

describe("writing in a shape", () => {
  const free = holder({ boundElements: null });
  const none = new Map();
  it("ties nothing to a plain shape, and still does to a note or an arrow", () => {
    expect(bindsText(free, none)).toBe(false);
    expect(bindsText(holder(), new Map([["t", label({ containerId: null })]]))).toBe(false);
    expect(bindsText(holder(), new Map([["t", label()]]))).toBe(true);
    expect(newTextIn(free, true, [free])).toEqual([]);
    const note = el({ id: "n", type: "rectangle", customData: { drawlithNote: "note" } });
    expect(newTextIn(note, true, [note])).toBeUndefined();
    expect(bindsText(el({ id: "a", type: "arrow" }), none)).toBe(true);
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

describe("the middle of a turned shape", () => {
  it.each(["triangle", "speech", "thought", "heart", "right-triangle"])("turns with a %s", (id) => {
    const def = SHAPES.find((d) => d.id === id)!;
    const level = shapeElements(def, 0, 0, 200, 150, PEN).map((e, i) => ({ ...e, id: `p${i}`, angle: 0, isDeleted: false }) as ExcalidrawElement);
    const box = level.find((e) => e.type === "rectangle")!;
    const from = middleOf(box, level);
    // Turned a quarter about the middle of its text box, every part with it.
    const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
    const turnedParts = level.map((e) => {
      const p = "points" in e ? e.points.map((q) => [...q]) : null;
      const [mx, my] = p ? [0, 1].map((k) => (Math.min(...p.map((q) => q[k])) + Math.max(...p.map((q) => q[k]))) / 2) : [e.width / 2, e.height / 2];
      const [dx, dy] = [e.x + mx - cx, e.y + my - cy];
      return { ...e, ...(p ? { points: p } : {}), angle: Math.PI / 2, x: cx - dy - mx, y: cy + dx - my } as unknown as ExcalidrawElement;
    });
    const to = middleOf(turnedParts.find((e) => e.type === "rectangle")!, turnedParts);
    expect(to.x).toBeCloseTo(cx - (from.y - cy), 3);
    expect(to.y).toBeCloseTo(cy + (from.x - cx), 3);
    expect(to.width).toBeCloseTo(from.width, 3);
  });
});

describe("the fill a free text lies on", () => {
  const text = (o: object = {}) => label({ containerId: null, x: 90, y: 37, ...o });
  const under = (...els: ExcalidrawElement[]) => paperUnder(els.at(-1) as never, els as never);
  const yellow = (o: object = {}) => el({ id: "y", type: "rectangle", backgroundColor: "#ffec99", ...o });
  const black = (o: object = {}) => el({ id: "b", type: "ellipse", backgroundColor: "#000000", ...o });
  it("is the topmost one below it", () => {
    expect(under(yellow(), text())).toBe("#ffec99");
    expect(under(yellow(), black(), text())).toBe("#000000");
    expect(under(yellow(), text({ x: 900 }))).toBeUndefined();
    expect(paperUnder(text() as never, [text(), yellow()] as never)).toBeUndefined();
  });
  it("follows the outline, not the box around it", () => {
    const corner = { x: 4, y: 2, width: 12, height: 10 };
    expect(under(yellow(), text(corner))).toBe("#ffec99");
    expect(under(yellow({ type: "ellipse" }), text(corner))).toBeUndefined();
    expect(under(yellow({ type: "diamond" }), text(corner))).toBeUndefined();
    const triangle = yellow({ type: "line", x: 100, points: [[0, 0], [100, 100], [-100, 100], [0, 0]] });
    expect(under(triangle, text(corner))).toBeUndefined();
    expect(under(triangle, text({ y: 60 }))).toBe("#ffec99");
    expect(under(yellow({ type: "line", points: [[0, 0], [200, 0], [200, 100]] }), text())).toBeUndefined();
  });
  it("turns with the shape and with the text", () => {
    const bar = { y: 40, height: 20 };
    const above = text({ y: -40 });
    expect(under(yellow(bar), above)).toBeUndefined();
    expect(under(yellow({ ...bar, angle: Math.PI / 2 }), text({ y: -40, width: 16 }))).toBe("#ffec99");
    const long = { x: 0, y: 40, width: 200, height: 20 };
    expect(under(yellow(bar), text(long))).toBe("#ffec99");
    expect(under(yellow({ ...bar, y: 44, height: 12 }), text({ ...long, angle: Math.PI / 2 }))).toBeUndefined();
  });
  it("sees through what is see-through", () => {
    expect(under(yellow(), black({ backgroundColor: "#00000040" }), text())).toBe("#ffec99");
    expect(under(yellow(), black({ opacity: 14 }), text())).toBe("#ffec99");
    expect(under(yellow(), black({ customData: { drawlithHide: true } }), text())).toBe("#ffec99");
  });
  it("goes by most of the text where it lies on two", () => {
    expect(under(yellow({ width: 100 }), text({ x: 60, width: 60 }))).toBe("#ffec99");
    expect(under(yellow({ width: 100 }), text({ x: 85, width: 60 }))).toBeUndefined();
  });
});
