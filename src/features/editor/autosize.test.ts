import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@excalidraw/excalidraw", () => ({
  FONT_FAMILY: { Nunito: 6 },
  newElementWith: (e: object, u: object) => ({ ...e, ...u, version: ((e as { version: number }).version ?? 0) + 1 }),
}));

const { fitScene, holds, layout, modeOf, newLabel, placeText, sizeFor, spills, tokens, withMode, wrap, writingWidth, PAD } = await import("./autosize");

// 10px per character keeps the arithmetic readable.
const m = (s: string) => s.length * 10;
const text = (originalText: string) => ({ originalText, fontSize: 20, fontFamily: 6, lineHeight: 1.25 as never });

const shape = (type: string, width: number, height: number, more: object = {}) =>
  ({ id: "c", type, x: 0, y: 0, width, height, angle: 0, groupIds: [], boundElements: [{ id: "t", type: "text" }], ...more }) as never;
const label = (originalText: string, more: object = {}) =>
  ({ ...text(originalText), id: "t", type: "text", containerId: "c", x: 0, y: 0, width: 0, height: 25, angle: 0, groupIds: [], text: originalText, textAlign: "center", verticalAlign: "middle", ...more }) as never;

describe("keeping proportions", () => {
  const fit = { minW: 100, minH: 100, maxW: 200, keep: true };
  it("keeps a circle round, grows it no more than it needs, and gives the size back", () => {
    const circle = shape("ellipse", 100, 100);
    const small = sizeFor(circle, label("hi"), fit, undefined, [], m);
    expect([small.w, small.h]).toEqual([100, 100]);
    const grown = sizeFor(circle, label("several words that need a good deal more room"), fit, undefined, [], m);
    expect(grown.w).toBeGreaterThan(100);
    expect(grown.w).toBe(grown.h);
    // Every corner of the text is inside the circle.
    expect(Math.hypot(grown.tw / 2, grown.th / 2)).toBeLessThanOrEqual(grown.w / 2);
    expect(sizeFor(circle, label("hi"), fit, undefined, [], m).w).toBe(100);
  });
  it("does not break a word it can grow for", () => {
    expect(sizeFor(shape("ellipse", 100, 100), label("important"), fit, undefined, [], m).lines).toEqual(["important"]);
  });
  it("gives the same size when asked again at the size it gave", () => {
    const long = label("several words that need a good deal more room");
    const { w, h } = sizeFor(shape("ellipse", 100, 100), long, fit, undefined, [], m);
    expect(sizeFor(shape("ellipse", w, h), long, fit, undefined, [], m)).toMatchObject({ w, h });
  });
});

describe("a fixed size", () => {
  const fixed = (w: number, h: number) => shape("rectangle", w, h, { customData: { drawlithFit: false, drawlithFixed: true } });
  it("keeps the size and every word, and says when the text runs past it", () => {
    const words = "far more words than this small shape has room for";
    const s = sizeFor(fixed(100, 60), label(words), false, undefined, [], m);
    expect([s.w, s.h]).toEqual([100, 60]);
    expect(s.lines.join(" ").replace(/\s+/g, " ")).toBe(words);
    expect(spills(fixed(100, 60), label(words, { height: s.th }))).toBe(true);
    expect(spills(fixed(100, 60), label("hi"))).toBe(false);
  });
  it("starts text that is too tall at the top", () => {
    const at = (height: number) => placeText(fixed(100, 60), { width: 40, height, textAlign: "center", verticalAlign: "middle" }).y;
    expect(at(20)).toBe(20);
    expect(at(200)).toBe(PAD);
  });
});

describe("modes", () => {
  it("leaves older shapes to the engine until a mode is chosen", () => {
    expect(holds(shape("ellipse", 100, 100))).toBe(false);
    expect(holds(shape("rectangle", 100, 100, { customData: { drawlithFit: false } }))).toBe(false);
    const state = { selectedElementIds: { c: true }, editingTextElement: null } as never;
    expect(fitScene([shape("ellipse", 100, 180), label("old text")], state)).toBeNull();
  });
  it("switches both ways, without losing the size it was drawn at", () => {
    const circle = shape("ellipse", 100, 100);
    const keep = withMode(circle, "keep", [circle]);
    expect([modeOf(keep), holds(keep)]).toEqual(["keep", true]);
    const fixed = withMode(keep, "fixed", [keep]);
    expect([modeOf(fixed), holds(fixed)]).toEqual(["fixed", true]);
    const auto = withMode({ ...keep, width: 300, height: 300 } as never, "auto", [keep]);
    expect(modeOf(auto)).toBe("auto");
    expect(auto.customData!.drawlithFit).toMatchObject({ minW: 100, minH: 100 });
    expect(auto.customData).not.toHaveProperty("drawlithFixed");
  });
  it("looks after a circle from its first text, and leaves a plain rectangle to resize", () => {
    expect(newLabel(shape("ellipse", 100, 100, { id: "new" }))).toBe(true);
    expect(holds(shape("ellipse", 100, 100, { id: "new" }))).toBe(true);
    expect(newLabel(shape("rectangle", 100, 100))).toBe(false);
  });
});

describe("wrap", () => {
  it("breaks between words, then inside words that are too long", () => {
    expect(wrap("one two three", 70, m)).toEqual(["one two", "three"]);
    expect(wrap("abcdefghij", 40, m)).toEqual(["abcd", "efgh", "ij"]);
    expect(wrap("a\n\nb", 100, m)).toEqual(["a", "", "b"]);
  });
});

describe("layout", () => {
  const fit = { minW: 100, minH: 60, maxW: 300 };
  it("never goes below the minimum size", () => {
    const l = layout(text("hi"), fit, m);
    expect([l.w, l.h]).toEqual([100, 60]);
  });
  it("grows wider with the longest line, then wraps at the maximum and grows taller", () => {
    expect(layout(text("a line of twenty chr"), fit, m).w).toBe(200 + 2 * PAD);
    const long = layout(text("this sentence is far too long for one line here"), fit, m);
    expect(long.w).toBe(300);
    expect(long.text.split("\n").length).toBe(2);
    expect(long.h).toBe(Math.ceil(2 * 25 + 2 * PAD));
  });
  it("shrinks back when text is removed", () => {
    const grown = layout(text("one\ntwo\nthree\nfour"), fit, m);
    const shrunk = layout(text("one"), fit, m);
    expect(grown.h).toBeGreaterThan(shrunk.h);
    expect(shrunk.h).toBe(60);
  });
});

describe("the same lines while writing and after", () => {
  it("breaks a line where the engine does", () => {
    const engine = readFileSync("node_modules/@excalidraw/excalidraw/dist/dev/chunk-4FTI6OG3.js", "utf8").replace(/\r\n/g, "\n");
    const code = engine.slice(engine.indexOf("var cachedCjkRegex;"), engine.indexOf("var wrapText = "));
    const parse = new Function(`${code}; return parseTokens;`)() as (s: string) => string[];
    for (const line of [
      "Instead, it combines the microphone and desktop audio using an audio mixer.",
      "a well-known  half - open x-1 --flag and/or",
      "Hello(한글) た。「た」 World 价格￥100，你好！（好）",
      "ok 👍🏽 family 👨‍👩‍👧 flags 🇵🇰🇮🇳 1️⃣ a👍b",
      "f(x)(y) [a](b) {c}<d> …",
    ])
      expect(tokens(line)).toEqual(parse(line));
  });
  it("keeps spaces at the end only while there is room", () => {
    expect(wrap("one two   ", 40, m)).toEqual(["one", "two "]);
  });

  const words = "Instead, it combines the microphone and desktop audio using an audio mixer.";
  // Letters of different widths, as in a real font.
  const uneven = (s: string) => [...s].reduce((w, c) => w + (/[ilt,. ]/.test(c) ? 5.3 : /[mw]/.test(c) ? 16.7 : 10.1), 0);
  const written = (original: string, width: number, own?: number) => {
    const lines = wrap(original, width, uneven);
    return { ...text(original), text: lines.join("\n"), width: own ?? Math.max(...lines.map(uneven)) } as never;
  };
  it.each([words, "a well-known half-open interval", "incomprehensibilities of it all", "你好世界你好世界你好世界", "two\n\nparagraphs that each wrap somewhere"])("gives the browser room to break %j the same", (original) => {
    for (let width = 90; width < 500; width += 7)
      for (const own of [undefined, width]) {
        const t = written(original, width, own) as { text: string; width: number };
        const w = writingWidth(t as never, uneven);
        // The width the browser finds is a hair off, either way.
        if (w - Math.max(...t.text.split("\n").map(uneven)) < 0.5) continue; // No width has room both ways.
        for (const off of [0.9995, 1, 1.0005]) expect(wrap(original, w, (s) => uneven(s) * off).join("\n")).toBe(t.text);
      }
  });
  it("has spare room beside a line that fills its text exactly", () => {
    const t = written(words, 400) as { width: number };
    expect(writingWidth(t as never, uneven) - t.width).toBeGreaterThan(1);
  });
});
