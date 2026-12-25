import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { expect, test, vi } from "vitest";
import type { Asset } from "./assets";
import { fresh, partOf, renewed, linkedUse, usesOf } from "./components";

vi.mock("@excalidraw/excalidraw", () => ({ FONT_FAMILY: {} }));

const el = (id: string, o: object) => ({ id, type: "rectangle", x: 0, y: 0, width: 100, height: 50, groupIds: [], frameId: null, boundElements: null, version: 1, ...o }) as unknown as ExcalidrawElement;
const card = (v: number, words: string): Asset<"component"> => ({
  id: "card",
  kind: "component",
  name: "Card",
  data: {
    v,
    files: [],
    elements: [
      el("a", { boundElements: [{ id: "b", type: "text" }], backgroundColor: v > 1 ? "red" : "blue", customData: { drawlithPart: { i: 0 } } }),
      el("b", { type: "text", containerId: "a", text: words, originalText: words, customData: { drawlithPart: { i: 1 } } }),
      ...(v > 1 ? [el("c", { type: "ellipse", y: 60, customData: { drawlithPart: { i: 2 } } })] : []),
    ],
  },
});

test("a copy has new ids, tied together the same way", () => {
  const [a, b] = fresh(card(1, "Hi").data.elements);
  expect(a.id).not.toBe("a");
  expect((b as { containerId?: string }).containerId).toBe(a.id);
  expect(a.boundElements).toEqual([{ id: b.id, type: "text" }]);
});

test("a use takes the newer version but keeps its place, its ids, its own words and arrows from outside", () => {
  const use = fresh(usesOf(card(1, "Hi"))).map((e) => ({ ...e, x: e.x + 500 })) as ExcalidrawElement[];
  (use[0].boundElements as { id: string; type: string }[]).push({ id: "arrow", type: "arrow" });
  const { next, removed } = renewed([use[0], { ...use[1], originalText: "Mine" } as never], card(2, "Hello"));
  expect(removed).toEqual([]);
  expect(next.map((e) => e.id).slice(0, 2)).toEqual(use.map((e) => e.id));
  expect(next[0]).toMatchObject({ x: 500, backgroundColor: "red" });
  expect(next[0].boundElements).toContainEqual({ id: "arrow", type: "arrow" });
  expect((next[1] as { originalText?: string }).originalText).toBe("Mine");
  expect(partOf(next[2])).toMatchObject({ c: "card", v: 2, i: 2 });
  // Words nobody changed here follow the component.
  expect((renewed(use, card(2, "Hello")).next[1] as { originalText?: string }).originalText).toBe("Hello");
});

test("several things are one use when they share a group", () => {
  const use = fresh(usesOf(card(2, "Hi")));
  expect(linkedUse(use, use)?.els).toHaveLength(3);
  expect(linkedUse([use[0], el("x", {})], use)).toBeNull();
});
