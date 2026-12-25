import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { expect, test, vi } from "vitest";
import { finishFor, finishOf } from "./finish-switch";

vi.mock("@excalidraw/excalidraw", () => ({ FONT_FAMILY: {} }));
const el = (o: object) => ({ id: "a", type: "rectangle", roughness: 0, locked: false, customData: { drawlithName: "Mine" }, ...o }) as unknown as ExcalidrawElement;
const then = (e: ExcalidrawElement, to: "sketch" | "polished") => ({ ...e, ...finishFor(e, to) }) as ExcalidrawElement;

test("there and back gives exactly what was there", () => {
  const rough = el({ roughness: 2 });
  const poster = el({ type: "text", fontFamily: 7, lineHeight: 1.4 });
  expect(then(rough, "polished").roughness).toBe(0);
  expect(then(then(rough, "polished"), "sketch")).toEqual(rough);
  expect(then(poster, "sketch")).toMatchObject({ fontFamily: 5, lineHeight: 1.4 });
  expect(then(then(poster, "sketch"), "polished")).toEqual(poster);
});

test("a typeface you picked in between is kept, and code stays code", () => {
  const sketched = then(el({ type: "text", fontFamily: 6, lineHeight: 1.35 }), "sketch");
  expect(then({ ...sketched, fontFamily: 7 } as ExcalidrawElement, "polished")).toMatchObject({ fontFamily: 7 });
  expect(finishFor(el({ type: "text", fontFamily: 3, lineHeight: 1.2 }), "sketch")).toBeNull();
});

test("a mix has no finish of its own", () => {
  expect(finishOf([el({}), el({ roughness: 1 })])).toBeNull();
  expect(finishOf([el({ roughness: 1 }), el({ type: "text", fontFamily: 5 })])).toBe("sketch");
});
