import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { expect, it, vi } from "vitest";
import { canReplace, wordsOf } from "./replace";

vi.mock("@excalidraw/excalidraw", () => ({ FONT_FAMILY: {} }));

const el = (props: object) => ({ id: "a", locked: false, ...props }) as unknown as ExcalidrawElement;

it("finds the words of texts, frames and rich text or code blocks", () => {
  expect(wordsOf(el({ type: "text", text: "a\nb", originalText: "a b" }))).toBe("a b");
  expect(wordsOf(el({ type: "frame", name: "Plan" }))).toBe("Plan");
  const block = el({ type: "embeddable", customData: { drawlithRich: { doc: {}, text: "const x" } } });
  expect(wordsOf(block)).toBe("const x");
  expect(wordsOf(el({ type: "embeddable" }))).toBe("");
  expect(canReplace(block, new Map())).toBe(false);
});
