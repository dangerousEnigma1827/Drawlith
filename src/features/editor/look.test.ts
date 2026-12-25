import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { expect, test, vi } from "vitest";
import { lookFor, lookOf, lookTargets, readLook } from "./look";

vi.mock("@excalidraw/excalidraw", () => ({ FONT_FAMILY: {}, newElementWith: (e: object, c: object) => ({ ...e, ...c }) }));

const el = (o: object) =>
  ({ id: "a", type: "rectangle", x: 0, y: 0, width: 100, height: 100, groupIds: [], strokeColor: "#111111", backgroundColor: "#ffffff", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, roundness: { type: 3, value: 8 }, opacity: 80, locked: false, boundElements: null, ...o }) as unknown as ExcalidrawElement;
const label = el({ id: "t", type: "text", containerId: "a", fontSize: 28, fontFamily: 6, lineHeight: 1.35, textAlign: "center", originalText: "Hi" });
const source = el({ boundElements: [{ id: "t", type: "text" }], groupIds: ["g"], frameId: "f", link: "x", customData: { drawlithFit: { minW: 1 } } });
const note = el({ id: "n", strokeColor: "transparent", customData: { drawlithNote: "note" } });

test("a look holds style and nothing about what the element is", () => {
  const look = lookOf([source], [source, label])!;
  expect(look.shape).toEqual({ strokeColor: "#111111", backgroundColor: "#ffffff", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, radius: 8 });
  expect(look.text?.fontSize).toBe(28);
  const all = JSON.stringify([look, lookFor(el({ id: "b" }), look), lookFor(label, look)]);
  for (const k of ["id", "groupIds", "frameId", "link", "customData", "locked", "boundElements", "containerId", "originalText"]) expect(all).not.toContain(`"${k}"`);
});

test("a note takes the paper but not the line; its shadow and locked things take nothing", () => {
  const look = lookOf([source], [source, label])!;
  expect(lookFor(note, look)).toEqual({ backgroundColor: "#ffffff", fillStyle: "solid", opacity: 80 });
  expect(lookFor(el({ customData: { drawlithNote: "shadow" } }), look)).toBeNull();
  expect(lookFor(el({ customData: { drawlithHidden: true } }), look)).toBeNull();
  expect(lookFor(el({ locked: true }), look)).toBeNull();
});

test("a note's missing outline does not make an arrow vanish", () => {
  const look = lookOf([note], [note])!;
  expect(lookFor(el({ type: "arrow", strokeColor: "#222222" }), look)).toMatchObject({ strokeColor: "#222222" });
});

test("a click takes the smallest shape around it, and the shape a text is in", () => {
  const big = el({ id: "big", width: 500, height: 500 });
  const small = el({ id: "small", x: 10, y: 10, width: 50, height: 50 });
  expect(lookTargets(null, 20, 20, [small, big])[0].id).toBe("small");
  expect(lookTargets(label, 20, 20, [source, label])[0].id).toBe("a");
  expect(lookTargets(null, 900, 900, [small, big])).toEqual([]);
});

test("a stored style that isn't one is ignored", () => {
  expect(readLook({ shape: { strokeColor: 4 }, opacity: 1 })).toBeNull();
  expect(readLook("x")).toBeNull();
  expect(readLook(lookOf([source], [source, label]))).not.toBeNull();
});

test("effects travel with a look, and nothing else kept beside the element does", () => {
  const shadow = { x: 0, y: 4, blur: 12, color: "#000000", opacity: 20 };
  const fancy = el({ customData: { drawlithName: "Mine", drawlithFx: { shadow, shape: "star" } } });
  const look = lookOf([fancy], [fancy])!;
  expect(look.fx).toEqual({ shadow });
  expect(lookFor(el({ customData: { drawlithName: "Theirs" } }), look)!.customData).toEqual({ drawlithName: "Theirs", drawlithFx: { shadow } });
  // A plain look takes effects away.
  expect(lookFor(fancy, lookOf([source], [source, label])!)!.customData).toEqual({ drawlithName: "Mine", drawlithFx: { shape: "star" } });
});
