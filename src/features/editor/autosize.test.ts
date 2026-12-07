import { describe, expect, it, vi } from "vitest";

vi.mock("@excalidraw/excalidraw", () => ({
  FONT_FAMILY: { Nunito: 6 },
  newElementWith: (e: object, u: object) => ({ ...e, ...u, version: ((e as { version: number }).version ?? 0) + 1 }),
}));

const { layout, wrap, PAD } = await import("./autosize");

// 10px per character keeps the arithmetic readable.
const m = (s: string) => s.length * 10;
const text = (originalText: string) => ({ originalText, fontSize: 20, fontFamily: 6, lineHeight: 1.25 as never });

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
