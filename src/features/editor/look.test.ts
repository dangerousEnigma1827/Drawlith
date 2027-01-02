import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { expect, test, vi } from "vitest";
import type { Engine } from "./engine";
import { applyLook, familiesOf, lookFor, lookOf, lookTargets, readLook, restOf, textLookOf, wears } from "./look";

vi.mock("@excalidraw/excalidraw", () => ({
  FONT_FAMILY: {},
  newElementWith: (e: object, c: object) => ({ ...e, ...c }),
  mutateElement: (e: object, c: object) => Object.assign(e, JSON.parse(JSON.stringify(c))),
  drawlithEngine: { redrawTextBoundingBox: () => {} },
  CaptureUpdateAction: { IMMEDIATELY: "one step", EVENTUALLY: "with the next step" },
}));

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

test("what a style came from decides what it gives: a line has no fill or corners to take away", () => {
  const line = el({ type: "line", points: [[0, 0], [9, 0]], strokeColor: "#e03131", backgroundColor: "transparent", strokeStyle: "dashed", roundness: null });
  const look = lookOf([line], [line])!;
  expect(look.family).toBe("line");
  const onShape = lookFor(el({}), look)!;
  expect(onShape).toMatchObject({ strokeColor: "#e03131", strokeStyle: "dashed" });
  for (const k of ["backgroundColor", "fillStyle", "roundness"]) expect(onShape).not.toHaveProperty(k);
  // And a line takes none from a shape; a picture, a frame and a highlight take nothing at all.
  const shape = lookOf([source], [source, label])!;
  expect(lookFor(line, shape)).not.toHaveProperty("backgroundColor");
  expect(lookFor(el({ type: "freedraw", points: [[0, 0], [9, 0]] }), shape)).not.toHaveProperty("strokeStyle");
  for (const o of [{ type: "image" }, { type: "frame" }, { type: "line", points: [], customData: { drawlithHighlight: true } }]) expect(lookFor(el(o), shape)).toBeNull();
});

test("an older style is placed by what it holds, and offered everywhere it could be from", () => {
  const shape = { strokeColor: "#111111", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, radius: 0 };
  const text = { strokeColor: "#111111", fontSize: 20, fontFamily: 5, lineHeight: 1.25, textAlign: "left" };
  expect(familiesOf({ shape, opacity: 100 })).toEqual(["shape", "line", "draw"]);
  // An older line could carry a fill that was never drawn.
  expect(familiesOf({ shape: { ...shape, backgroundColor: "#ffec99", radius: 32 }, opacity: 100 })).toContain("line");
  expect(familiesOf({ shape, heads: { start: null, end: "arrow" }, text, opacity: 100 })).toEqual(["line"]);
  expect(familiesOf({ shape, text, opacity: 100 })).toEqual(["shape"]);
  expect(familiesOf({ shape: { ...shape, radius: 8 }, opacity: 100 })).toEqual(["shape"]);
  expect(familiesOf({ text, opacity: 100 })).toEqual(["text"]);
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

test("a text's own style is kept whole, also from inside a shape, and is told apart from one with effects", () => {
  const marked = el({ ...label, customData: { drawlithFx: { text: { background: "#fff3bf" } } } });
  const style = readLook(JSON.parse(JSON.stringify(textLookOf(marked))))!;
  expect(style.shape).toBeUndefined();
  expect(wears(textLookOf(marked)!, style)).toBe(true);
  expect(wears(textLookOf(label)!, style)).toBe(false);
});

test("a style picked before writing gives the finished text only what the pen could not", () => {
  const written = label as ExcalidrawTextElement;
  const own = textLookOf(label)!;
  expect(restOf(own, written)).toBeNull();
  // Its colour was changed after the style was picked: that choice stays.
  const rest = restOf({ ...own, text: { ...own.text!, strokeColor: "#e03131" }, textFx: { background: "#fff3bf" } }, written)!;
  expect(rest.text!.strokeColor).toBe("#111111");
  expect(rest.textFx).toEqual({ background: "#fff3bf" });
});

/** A board that keeps what is put on it, and how each change went into the history. */
function boardOf(elements: ExcalidrawElement[], editing?: string) {
  const steps: string[] = [];
  const state = { editingTextElement: editing ? { id: editing } : null, selectedElementIds: {} };
  const recorded = new Map(elements.map((e) => [e.id, { ...e }]));
  const engine = {
    api: { getSceneElements: () => elements, getSceneElementsIncludingDeleted: () => elements, getAppState: () => state },
    app: {
      store: { snapshot: { elements: recorded } },
      scene: { getNonDeletedElementsMap: () => new Map(elements.map((e) => [e.id, e])) },
      syncActionResult: (r: { elements: ExcalidrawElement[]; captureUpdate: string }) => {
        elements = r.elements;
        steps.push(r.captureUpdate);
      },
    },
  } as unknown as Engine;
  return { engine, steps, state, recorded, get: (id: string) => elements.find((e) => e.id === id) as ExcalidrawTextElement };
}
const marked = { opacity: 100, text: { strokeColor: "#111111", fontSize: 28, fontFamily: 6, lineHeight: 1.35, textAlign: "left" }, textFx: { background: "#fff3bf" } };
const free = () => el({ id: "t", type: "text", containerId: null, autoResize: true, fontSize: 20, fontFamily: 5, lineHeight: 1.25, textAlign: "left", originalText: "Hi" });
const fonts = (load: () => Promise<unknown>) => vi.stubGlobal("document", { fonts: { load } });

test("a highlighted style on a text is one step to undo; while the text is written it is part of the writing", async () => {
  fonts(async () => []);
  const done = boardOf([free()]);
  await applyLook(done.engine, new Set(["t"]), marked);
  expect(done.get("t")).toMatchObject({ fontSize: 28, customData: { drawlithFx: { text: { background: "#fff3bf" } } } });
  expect(done.steps).toEqual(["one step"]);
  // Undo skips what was undefined, so the first effect of a plain text needs something to go back to.
  expect(done.recorded.get("t")!.customData).toEqual({});
  const open = boardOf([free()], "t");
  await applyLook(open.engine, new Set(["t"]), marked);
  expect(open.get("t").fontSize).toBe(28);
  expect(open.steps).toEqual(["with the next step"]);
});

test("a style whose typeface comes late is its own step if the writing ended meanwhile", async () => {
  let arrive = () => {};
  fonts(() => new Promise<void>((r) => (arrive = r)));
  const b = boardOf([free()], "t");
  const applied = applyLook(b.engine, new Set(["t"]), marked);
  b.state.editingTextElement = null;
  arrive();
  await applied;
  expect(b.steps).toEqual(["one step"]);
});

test("the last style asked for wins, whichever typeface loads first, and other texts keep theirs", async () => {
  const waiting: (() => void)[] = [];
  fonts(() => new Promise<void>((r) => waiting.push(r)));
  const b = boardOf([free(), el({ ...free(), id: "u" })]);
  const first = applyLook(b.engine, new Set(["t", "u"]), marked);
  const second = applyLook(b.engine, new Set(["t"]), { opacity: 100, text: { ...marked.text, fontSize: 44 } });
  waiting[1]();
  await second;
  waiting[0]();
  await first;
  expect([b.get("t").fontSize, b.get("u").fontSize]).toEqual([44, 28]);
  expect(b.get("t").customData).toBeUndefined();
});
