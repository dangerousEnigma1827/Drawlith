import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { expect, it, vi } from "vitest";
import type { Kind } from "./capabilities";

vi.mock("@excalidraw/excalidraw", () => ({ FONT_FAMILY: {}, drawlithEngine: {}, CaptureUpdateAction: {}, newElementWith: (e: object, c: object) => ({ ...e, ...c }) }));
const { capsOf, capsOfTool, kindOf, leftoversOf, permits } = await import("./capabilities");

let n = 0;
const el = (o: object) => ({ id: `e${++n}`, type: "rectangle", groupIds: [], boundElements: null, backgroundColor: "transparent", isDeleted: false, ...o }) as unknown as ExcalidrawElement;
const caps = (sel: ExcalidrawElement[], all = sel, group: string | null = null) => capsOf(sel, new Map(all.map((e) => [e.id, e])), group);
const open = [[0, 0], [100, 0], [100, 80]];
const closed = [...open, [2, 2]];
const line = (o: object = {}) => el({ type: "line", points: [[0, 0], [100, 0]], ...o });
const words = (o: object = {}) => el({ type: "text", text: "Hi", containerId: null, ...o });
const withLabel = (o: object, text = "Hi") => {
  const t = words({ text });
  const e = el({ ...o, boundElements: [{ id: t.id, type: "text" }] });
  return { e, t: { ...t, containerId: e.id } as ExcalidrawElement };
};
const note = (group: string) => {
  const { e, t } = withLabel({ customData: { drawlithNote: "note" }, backgroundColor: "#ffec99", groupIds: [group] });
  return [el({ customData: { drawlithNote: "shadow" }, groupIds: [group] }), e, { ...t, groupIds: [group] } as ExcalidrawElement];
};
const star = (group: string) => [line({ points: closed, customData: { drawlithShape: { kind: "star" } }, groupIds: [group] }), el({ customData: { drawlithHidden: true }, groupIds: [group] })];

it("tells apart what the engine calls the same", () => {
  const rich = (type: string) => ({ type: "embeddable", customData: { drawlithRich: { doc: { type: "doc", content: [{ type }] }, text: "" } } });
  const cases: [object, Kind][] = [
    [{ type: "line", points: open }, "line"],
    [{ type: "line", points: closed }, "closedLine"],
    [{ type: "line", points: closed, customData: { drawlithShape: { kind: "star" } } }, "polygon"],
    [{ type: "line", points: open, customData: { drawlithShape: { kind: "bracket" } } }, "openShape"],
    [{ type: "line", points: open, customData: { drawlithHighlight: true } }, "highlight"],
    [{ type: "freedraw", points: open }, "drawing"],
    [{ type: "freedraw", points: closed }, "closedDrawing"],
    [rich("codeBlock"), "code"],
    [rich("paragraph"), "rich"],
    [{ type: "embeddable", link: "https://example.com" }, "embed"],
    [{ customData: { drawlithTextBox: true } }, "textBox"],
    [{ type: "something-new" }, "unknown"],
  ];
  for (const [o, kind] of cases) expect(kindOf(el(o))).toBe(kind);
});

it("gives an open line its line, and nothing of a shape", () => {
  const c = caps([line()]);
  for (const p of ["stroke", "weight", "lineStyle", "character", "opacity", "w", "h", "angle"] as const) expect(c.can(p)).toBe(true);
  for (const p of ["fill", "pattern", "gradient", "corners", "shadow", "ratio", "curve", "size"] as const) expect(c.can(p)).toBe(false);
  expect(c.families).toEqual(["line"]);
  expect(caps([line({ points: open })]).can("curve")).toBe(true);
});

it("gives a new kind no shape controls", () => {
  const c = caps([el({ type: "something-new" })]);
  expect(c.can("fill") || c.can("stroke") || c.may("saveStyle")).toBe(false);
  expect(c.can("opacity")).toBe(true);
});

it("offers words' controls only where there are words", () => {
  expect(caps([el({})]).can("size")).toBe(false);
  const { e, t } = withLabel({});
  const c = caps([e], [e, t]);
  expect([c.can("size"), c.can("place"), c.can("lineSpacing")]).toEqual([true, true, false]);
  expect(c.families).toEqual(["shape", "text"]);
  const arrow = withLabel({ type: "arrow", points: open }, "two\nlines");
  const a = caps([arrow.e], [arrow.e, arrow.t]);
  expect([a.can("size"), a.can("place"), a.can("heads")]).toEqual([true, false, true]);
});

it("shares only what every selected thing can take", () => {
  const c = caps([el({}), line()]);
  expect([c.can("stroke"), c.can("lineStyle"), c.can("fill"), c.can("corners")]).toEqual([true, true, false, false]);
  expect(c.can("ratio")).toBe(true);
  expect([c.may("link"), c.may("saveStyle"), c.may("group"), c.may("flip")]).toEqual([false, false, true, true]);
  expect(caps([el({ type: "image" }), words()]).can("stroke")).toBe(false);
});

it("sees a note and a library shape as one thing, and never takes them apart", () => {
  const one = note("g");
  const c = caps(one);
  expect(c.subjects.map((s) => s.kind)).toEqual(["note"]);
  expect([c.can("paper"), c.can("size"), c.can("fill"), c.may("ungroup"), c.may("group")]).toEqual([true, true, false, false, false]);
  const s = star("s");
  expect(caps(s).subjects).toHaveLength(1);
  expect(caps(s).may("ungroup")).toBe(false);
  const mine = [...note("g2"), ...star("s2")].map((e) => ({ ...e, groupIds: [...e.groupIds, "mine"] }) as ExcalidrawElement);
  expect(caps(mine).may("ungroup")).toBe(true);
  expect(caps(mine.slice(0, 3), mine, "mine").may("ungroup")).toBe(false);
});

it("refuses an action however it is asked for", () => {
  const l = caps([line()]);
  expect(permits(l, "changeBackgroundColor")).toBe(false);
  expect(permits(l, "drawlith:fx", { change: { kind: "gradient" } })).toBe(false);
  expect(permits(l, "drawlith:fx", { change: { kind: "line" } })).toBe(true);
  expect(permits(l, "changeStrokeWidth")).toBe(true);
  const block = caps([el({ type: "embeddable", customData: { drawlithRich: { doc: { type: "doc", content: [] }, text: "" } } })]);
  expect([permits(block, "hyperlink"), permits(block, "drawlith:size", { side: "h" }), permits(block, "drawlith:size", { side: "w" })]).toEqual([false, false, true]);
  expect(permits(caps([el({ type: "image" })]), "pasteStyles")).toBe(false);
  expect(permits(l, "duplicateSelection")).toBe(true);
});

it("prepares the next shape with what it will have", () => {
  expect(capsOfTool("line").can("fill")).toBe(false);
  expect(capsOfTool("rectangle").can("fill")).toBe(true);
  expect(capsOfTool("rectangle").can("shadow")).toBe(false);
  expect(capsOfTool("shape:star").can("corners")).toBe(false);
  expect(capsOfTool("text").can("size")).toBe(true);
  expect(capsOfTool("hand").can("stroke")).toBe(false);
});

it("finds what an older version left on a thing", () => {
  const fx = { shadow: { x: 0 }, gradient: { stops: [] } };
  expect(leftoversOf(line({ backgroundColor: "#ff0000", customData: { drawlithFx: fx } }))).toEqual(["shadow", "unused fill"]);
  expect(leftoversOf(el({ backgroundColor: "#ff0000", customData: { drawlithFx: fx } }))).toEqual([]);
});
