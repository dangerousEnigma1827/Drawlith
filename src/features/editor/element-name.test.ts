import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { expect, it, vi } from "vitest";
import { nameOfSelection } from "./element-name";

vi.mock("@excalidraw/excalidraw", () => ({ FONT_FAMILY: {}, drawlithEngine: {} }));

const el = (o: object) => ({ id: "a", groupIds: [], ...o }) as unknown as ExcalidrawElement;

it("names a selection as Drawlith does, not as the engine does", () => {
  expect(nameOfSelection([])).toBe("");
  expect(nameOfSelection([el({ type: "freedraw" })])).toBe("Drawing");
  expect(nameOfSelection([el({ type: "embeddable", customData: { drawlithRich: { doc: { type: "doc", content: [] }, text: "a" } } })])).toBe("Rich text");
  const outline = el({ type: "line", groupIds: ["g"], customData: { drawlithShape: { kind: "star" } } });
  const box = el({ id: "b", type: "rectangle", groupIds: ["g"], customData: { drawlithHidden: true } });
  expect(nameOfSelection([outline, box])).toBe("Star");
  expect(nameOfSelection([outline, el({ type: "arrow" })])).toBe("2 items");
});
