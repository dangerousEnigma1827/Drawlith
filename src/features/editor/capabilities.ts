import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { isCodeOnly, isRichBlock, richOf } from "@/features/docs/rich-flatten";
import { isNoteSheet, isTextBox, labelOf } from "./containers";
import { fxOf } from "./effects";
import { isFrame } from "./frames";
import { isHighlight } from "./highlighter";
import { isHiddenBox, shapeById, shapeOf } from "./shapes";
import { isNoteDecoration } from "./sticky-note";

/**
 * What each kind of thing on the board can be changed by: the one place that says so. The properties
 * panel, the style bar, the context menu, the command palette, the keys, saved styles and the code that
 * applies a change all ask here. The engine's own types are too coarse for it (a star, a straight line
 * and a highlight are all "line"), and a new kind shows only what is written here for it.
 */

export type Kind =
  | "shape" // A rectangle or a diamond.
  | "ellipse"
  | "polygon" // From the shape library, drawn as a closed line.
  | "openShape" // From the shape library, without an inside (a bracket).
  | "line"
  | "closedLine"
  | "arrow"
  | "drawing"
  | "closedDrawing"
  | "highlight"
  | "text"
  | "label" // The words in a shape.
  | "arrowLabel"
  | "textBox"
  | "note"
  | "image"
  | "frame"
  | "code"
  | "rich"
  | "embed"
  | "part" // A library shape's decoration, on its own.
  | "internal" // Never styled: a library shape's text box, a note's shadow.
  | "unknown";

type Words = "ink" | "size" | "face" | "marks" | "align" | "lineSpacing" | "place" | "fit" | "letters";
export type Prop =
  | Words
  | "stroke" | "weight" | "lineStyle" | "character"
  | "fill" | "pattern" | "gradient"
  | "corners" | "curve" | "sides" | "heads" | "path"
  | "paper" | "border" | "marker" | "picture" | "cut" | "frame"
  | "shadow" | "opacity"
  | "w" | "h" | "angle" | "ratio";
export type Act = "group" | "ungroup" | "flip" | "link" | "points" | "crop" | "takeTextOut" | "editText" | "addText" | "copyStyle" | "saveStyle" | "newStyle";
/** Saved styles are kept apart by what they are for. */
export type Family = "shape" | "line" | "draw" | "text";

interface Ability {
  props: readonly Prop[];
  acts: readonly Act[];
  family: Family | null;
}

const LINE = ["stroke", "weight", "lineStyle", "character"] as const;
const FILL = ["fill", "pattern", "gradient"] as const;
const BOX = ["w", "h", "angle"] as const;
/** Of the words in something. A shape without words doesn't have these (see `capsOf`). */
const WORDS = ["ink", "size", "face", "marks", "align", "lineSpacing", "place", "fit", "letters"] as const;
const TEXT = ["stroke", "size", "face", "marks", "align", "lineSpacing", "letters"] as const;
const STYLED = ["copyStyle", "saveStyle"] as const;

export const ABILITIES: Record<Kind, Ability> = {
  shape: { props: [...LINE, ...FILL, "corners", "shadow", "opacity", ...WORDS, ...BOX, "ratio"], acts: [...STYLED, "newStyle", "link", "takeTextOut"], family: "shape" },
  ellipse: { props: [...LINE, ...FILL, "shadow", "opacity", ...WORDS, ...BOX, "ratio"], acts: [...STYLED, "newStyle", "link", "takeTextOut"], family: "shape" },
  // Rounding the corners of an outline would melt it into a blob.
  polygon: { props: [...LINE, ...FILL, "sides", "shadow", "opacity", ...WORDS, ...BOX, "ratio"], acts: [...STYLED, "newStyle", "flip", "takeTextOut"], family: "shape" },
  openShape: { props: [...LINE, "shadow", "opacity", ...BOX, "ratio"], acts: [...STYLED, "newStyle", "flip", "link"], family: "shape" },
  line: { props: [...LINE, "curve", "opacity", ...BOX], acts: [...STYLED, "newStyle", "flip", "link", "points"], family: "line" },
  closedLine: { props: [...LINE, ...FILL, "curve", "shadow", "opacity", ...BOX, "ratio"], acts: [...STYLED, "newStyle", "flip", "link", "points"], family: "shape" },
  arrow: { props: [...LINE, "heads", "path", "opacity", "ink", "size", "face", "marks", ...BOX], acts: [...STYLED, "newStyle", "flip", "link", "points", "takeTextOut"], family: "line" },
  drawing: { props: ["stroke", "weight", "opacity", ...BOX], acts: [...STYLED, "newStyle", "flip", "link"], family: "draw" },
  // The engine fills a closed drawing, but nothing paints a gradient in one.
  closedDrawing: { props: ["stroke", "weight", "fill", "pattern", "opacity", ...BOX], acts: [...STYLED, "newStyle", "flip", "link"], family: "draw" },
  // Its thickness is the marker's own scale: another style would break it.
  highlight: { props: ["marker", "opacity", ...BOX], acts: ["flip", "link"], family: null },
  // The height follows the words.
  text: { props: [...TEXT, "shadow", "opacity", "w", "angle"], acts: [...STYLED, "newStyle", "link"], family: "text" },
  label: { props: [...TEXT, "place", "opacity"], acts: STYLED, family: "text" },
  arrowLabel: { props: [...TEXT, "opacity"], acts: STYLED, family: "text" },
  textBox: { props: [...LINE, ...FILL, "corners", "shadow", "opacity", ...WORDS, ...BOX], acts: [...STYLED, "link", "editText", "addText"], family: "text" },
  note: { props: ["paper", "border", "opacity", ...WORDS, ...BOX], acts: [...STYLED, "link", "editText"], family: "text" },
  image: { props: ["picture", "cut", "corners", "shadow", "opacity", ...BOX, "ratio"], acts: ["flip", "link", "crop"], family: null },
  frame: { props: ["frame", "opacity", "w", "h", "ratio"], acts: ["link"], family: null },
  // Blocks are as high as what is written in them, and their link is how they are known.
  code: { props: ["opacity", "w", "angle"], acts: [], family: null },
  rich: { props: ["stroke", "weight", "fill", "opacity", "w", "angle"], acts: [], family: null },
  embed: { props: ["corners", "opacity", ...BOX, "ratio"], acts: ["link"], family: null },
  part: { props: [...LINE, "shadow", "opacity", ...BOX], acts: [], family: null },
  internal: { props: [], acts: [], family: null },
  unknown: { props: ["opacity", ...BOX], acts: [], family: null },
};

/** Whether a path ends where it began, as the engine decides it: only then is there an inside to fill. */
function isClosed(e: ExcalidrawElement) {
  if (!("points" in e) || e.points.length < 3) return false;
  const [a, b] = [e.points[0], e.points[e.points.length - 1]];
  return Math.hypot(a[0] - b[0], a[1] - b[1]) <= 8;
}
type Custom = { drawlithShapePart?: boolean } | undefined;

/** `holder` is what a text is in, if it is at hand. */
export function kindOf(e: ExcalidrawElement, holder?: ExcalidrawElement): Kind {
  if (isHiddenBox(e) || isNoteDecoration(e)) return "internal";
  if (isNoteSheet(e)) return "note";
  if (isTextBox(e)) return "textBox";
  if (isHighlight(e)) return "highlight";
  if (isFrame(e)) return "frame";
  if (isRichBlock(e)) return isCodeOnly(richOf(e)!.doc) ? "code" : "rich";
  if ((e.customData as Custom)?.drawlithShapePart) return "part";
  switch (e.type as ExcalidrawElement["type"]) {
    case "rectangle":
    case "diamond":
      return "shape";
    case "ellipse":
      return "ellipse";
    case "line": {
      const shape = shapeOf(e);
      if (shape) return shapeById(shape.kind)?.open ? "openShape" : "polygon";
      return isClosed(e) ? "closedLine" : "line";
    }
    case "arrow":
      return "arrow";
    case "freedraw":
      return isClosed(e) ? "closedDrawing" : "drawing";
    case "text":
      return !(e as ExcalidrawTextElement).containerId ? "text" : holder?.type === "arrow" ? "arrowLabel" : "label";
    case "image":
      return "image";
    case "embeddable":
    case "iframe":
      return "embed";
    default:
      return "unknown";
  }
}

/** What also depends on the thing itself. */
const ONLY_IF: Partial<Record<Prop, (e: ExcalidrawElement) => boolean>> = {
  // Two points make a straight line either way.
  curve: (e) => "points" in e && e.points.length > 2,
  sides: (e) => !!shapeOf(e)?.sides,
  // A picture cut to a shape has that shape's corners.
  corners: (e) => !fxOf(e)?.shape,
};

/** Whether a property belongs to this element: asked wherever one is applied. */
export const has = (e: ExcalidrawElement, prop: Prop) => ABILITIES[kindOf(e)].props.includes(prop) && (ONLY_IF[prop]?.(e) ?? true);
/** Corners of any radius; a diamond's are only square or rounded. */
export const canRound = (e: ExcalidrawElement) => e.type !== "diamond" && has(e, "corners");

// ---------------------------------------------------------------------------
// A selection

type Els = readonly ExcalidrawElement[];
type ById = ReadonlyMap<string, ExcalidrawElement>;
export interface Subject {
  e: ExcalidrawElement;
  kind: Kind;
  /** Its words, or itself when it is a text. */
  texts: ExcalidrawTextElement[];
}

/**
 * The things a selection is made of, as you see them: a note is one thing, not a sheet, a shadow and a
 * text; a star is its outline, not also the box that holds its words.
 */
export function subjectsOf(selected: Els, byId: ById): Subject[] {
  const ids = new Set(selected.map((e) => e.id));
  const leads = new Set(selected.flatMap((e) => (e.groupIds[0] && (isNoteSheet(e) || isTextBox(e) || shapeOf(e)) ? [e.groupIds[0]] : [])));
  return selected.flatMap((e): Subject[] => {
    const holder = e.type === "text" && e.containerId ? byId.get(e.containerId) : undefined;
    const kind = kindOf(e, holder);
    if (kind === "internal" || (holder && ids.has(holder.id))) return [];
    const group = e.groupIds[0];
    if (kind === "part" && leads.has(group)) return [];
    if (kind === "text" && group && leads.has(group) && selected.some((c) => c.groupIds[0] === group && (isNoteSheet(c) || isTextBox(c)))) return [];
    if (e.type === "text") return [{ e, kind, texts: [e] }];
    const isBox = (b: ExcalidrawElement) => isHiddenBox(b) && !b.isDeleted && b.groupIds[0] === group;
    const box = kind === "polygon" && group ? (selected.find(isBox) ?? [...byId.values()].find(isBox)) : undefined;
    const label = labelOf(box ?? e, byId);
    return [{ e, kind, texts: label ? [label] : [] }];
  });
}

/** A group Drawlith made to hold one note or one library shape together. Taking it apart breaks the thing. */
export function isInternalGroup(id: string, elements: Iterable<ExcalidrawElement>) {
  let leads = 0;
  let parts = 0;
  for (const e of elements) {
    if (e.isDeleted || !e.groupIds.includes(id)) continue;
    if (e.groupIds[0] !== id) return false;
    if (isNoteSheet(e) || shapeOf(e)) leads++;
    else if (isNoteDecoration(e) || isHiddenBox(e) || (e.customData as Custom)?.drawlithShapePart) parts++;
    // A note's further texts live in its group.
    else if (e.type !== "text") return false;
  }
  return leads === 1 && parts > 0;
}

/** The groups you made, among those the selected things are in. Inside a group, only the ones within it. */
export function madeGroups(selected: Els, byId: ById, editingGroup: string | null): string[] {
  const outer = new Set(
    selected.flatMap((e) => {
      const at = editingGroup ? e.groupIds.indexOf(editingGroup) : e.groupIds.length;
      const g = at > 0 ? e.groupIds[at - 1] : undefined;
      return g ? [g] : [];
    }),
  );
  return [...outer].filter((g) => !isInternalGroup(g, byId.values()));
}

export interface Caps {
  subjects: readonly Subject[];
  /** The things themselves, without their parts and words. */
  els: Els;
  /** What a change of the look of things reaches: them and their decoration, not their words. */
  reach: ReadonlySet<string>;
  can(prop: Prop): boolean;
  may(act: Act): boolean;
  /** What a style saved from these is; null when they have none, or are of several kinds. */
  family: Family | null;
  /** The saved styles that fit. */
  families: readonly Family[];
}

const WORD_SET: ReadonlySet<Prop> = new Set(WORDS);
const MANY: ReadonlySet<Prop> = new Set<Prop>([...BOX, "ratio"]);
/** Only for one thing at a time. */
const SINGLE: ReadonlySet<Act> = new Set<Act>(["link", "points", "crop", "editText", "addText"]);

function canOne({ e, kind, texts }: Subject, prop: Prop) {
  if (!ABILITIES[kind].props.includes(prop) || ONLY_IF[prop]?.(e) === false) return false;
  // One line of words has nothing between its lines.
  if (prop === "lineSpacing") return texts.some((t) => t.text.includes("\n"));
  return !WORD_SET.has(prop) || texts.length > 0;
}

/** What can be done with a selection: only what every thing in it can take. */
export function capsOf(selected: Els, byId: ById, editingGroup: string | null = null): Caps {
  const subjects = subjectsOf(selected, byId);
  const many = subjects.length > 1;
  const some = subjects.length > 0;
  const families = new Set(subjects.map((s) => ABILITIES[s.kind].family));
  const family = families.size === 1 ? [...families][0] : null;
  const leads = new Set(subjects.map((s) => s.e.id));
  return {
    subjects,
    els: subjects.map((s) => s.e),
    reach: new Set(selected.filter((e) => leads.has(e.id) || kindOf(e) === "part").map((e) => e.id)),
    // Several things are sized and turned together, whatever they are.
    can: (prop) => some && ((many && MANY.has(prop)) || subjects.every((s) => canOne(s, prop))),
    may(act) {
      if (act === "group") return many;
      if (act === "ungroup") return madeGroups(selected, byId, editingGroup).length > 0;
      if (!some || (many && SINGLE.has(act))) return false;
      // The engine's link box opens for one element only.
      if (act === "link" && selected.filter((e) => e.type !== "text" || !e.containerId).length !== 1) return false;
      if (act === "saveStyle" || act === "copyStyle") return !!family;
      if (act === "flip" && many) return true;
      return subjects.every((s) => ABILITIES[s.kind].acts.includes(act));
    },
    family,
    families: !family ? [] : family === "shape" && subjects.every((s) => s.texts.length) ? ["shape", "text"] : [family],
  };
}

/** What the next thing drawn with a tool can be given beforehand. */
const AHEAD: ReadonlySet<Prop> = new Set<Prop>([...LINE, "fill", "pattern", "corners", "curve", "heads", "path", "size", "face", "align", "opacity"]);
function kindOfTool(tool: string): Kind | null {
  if (tool === "rectangle" || tool === "diamond") return "shape";
  if (tool === "ellipse" || tool === "arrow" || tool === "line" || tool === "text") return tool;
  if (tool === "freedraw") return "drawing";
  const def = tool.startsWith("shape:") ? shapeById(tool.slice(6)) : undefined;
  return !def ? null : def.native ? kindOfTool(def.native) : def.open ? "openShape" : "polygon";
}
export function capsOfTool(tool: string): Caps {
  const kind = kindOfTool(tool);
  const props = kind ? ABILITIES[kind].props : [];
  const words = kind === "text";
  return {
    subjects: [],
    els: [],
    reach: new Set(),
    can: (prop) => AHEAD.has(prop) && props.includes(prop) && (words || !WORD_SET.has(prop)),
    may: (act) => act === "newStyle" && !!kind,
    family: null,
    families: words ? ["text"] : [],
  };
}
export const isDrawingTool = (tool: string) => kindOfTool(tool) !== null;

// ---------------------------------------------------------------------------
// Actions

/** What an action needs the selection to take: any one of these. An action that isn't here fits everything. */
const NEEDS: Record<string, readonly (Prop | Act)[]> = {
  changeStrokeColor: ["stroke", "marker"],
  changeBackgroundColor: ["fill"],
  changeFillStyle: ["pattern"],
  changeStrokeWidth: ["weight"],
  changeStrokeStyle: ["lineStyle"],
  changeSloppiness: ["character"],
  changeRoundness: ["corners", "curve"],
  changeArrowhead: ["heads"],
  changeArrowType: ["path"],
  changeFontFamily: ["face"],
  changeFontSize: ["size"],
  increaseFontSize: ["size"],
  decreaseFontSize: ["size"],
  changeTextAlign: ["align"],
  changeVerticalAlign: ["place"],
  flipHorizontal: ["flip"],
  flipVertical: ["flip"],
  group: ["group"],
  ungroup: ["ungroup"],
  hyperlink: ["link"],
  linkToElement: ["link"],
  toggleLinearEditor: ["points"],
  cropEditor: ["crop"],
  unbindText: ["takeTextOut"],
  copyStyles: ["copyStyle"],
  "drawlith:roller": ["copyStyle"],
  "drawlith:saveStyle": ["saveStyle"],
  "drawlith:replaceImage": ["crop"],
  "drawlith:typeface": ["face"],
  "drawlith:textSize": ["size"],
  "drawlith:spacing": ["lineSpacing"],
  "drawlith:lineHeight": ["lineSpacing"],
  "drawlith:textColor": ["ink"],
  "drawlith:fit": ["fit"],
  "drawlith:radius": ["corners"],
  "drawlith:corners": ["corners"],
  "drawlith:sides": ["sides"],
  "drawlith:rotate": ["angle"],
  "drawlith:noteColor": ["paper"],
  "drawlith:border": ["border"],
  "drawlith:highlightSize": ["marker"],
  "drawlith:editText": ["editText"],
  "drawlith:addText": ["addText"],
};
const FX: Record<string, Prop> = { gradient: "gradient", shadow: "shadow", line: "lineStyle", shape: "cut", picture: "picture", text: "letters", mark: "marks", frame: "frame" };
const ACTS: ReadonlySet<string> = new Set<Act>(["group", "ungroup", "flip", "link", "points", "crop", "takeTextOut", "editText", "addText", "copyStyle", "saveStyle", "newStyle"]);

/** The engine's own actions that are checked before they run, however they were asked for. */
export const GUARDED = Object.keys(NEEDS).filter((a) => !a.startsWith("drawlith:"));

/** Whether an action fits the selection. What doesn't is neither offered nor done. */
export function permits(caps: Caps, action: string, value?: unknown): boolean {
  // A style gives each thing what it can take, so one that takes any will do.
  if (action === "pasteStyles") return caps.subjects.some((s) => ABILITIES[s.kind].acts.includes("copyStyle"));
  let needs = NEEDS[action];
  if (action === "drawlith:fx") needs = [FX[(value as { change: { kind: string } }).change.kind]];
  if (action === "drawlith:size") needs = [(value as { side: "w" | "h" }).side];
  if (action === "drawlith:fill") {
    const { mode, pattern } = (value as { change: { mode?: string; pattern?: string } }).change;
    needs = [pattern || mode === "pattern" ? "pattern" : "fill"];
  }
  return !needs || needs.some((n) => (ACTS.has(n) ? caps.may(n as Act) : caps.can(n as Prop)));
}

// ---------------------------------------------------------------------------

export type Leftover = "shadow" | "unused fill" | "line effect";
/** What an older Drawlith gave a thing that it no longer offers for it: kept as drawn, and removable. */
export function leftoversOf(e: ExcalidrawElement): Leftover[] {
  const fx = fxOf(e);
  const out: Leftover[] = [];
  if (fx?.shadow && !has(e, "shadow") && !(e.type === "text" && e.containerId)) out.push("shadow");
  if ((fx?.gradient && !has(e, "gradient")) || ((kindOf(e) === "line" || kindOf(e) === "drawing") && e.backgroundColor !== "transparent")) out.push("unused fill");
  if (fx?.line && !has(e, "lineStyle")) out.push("line effect");
  return out;
}
