import { drawlithEngine, FONT_FAMILY, mutateElement } from "@excalidraw/excalidraw";
import type { ElementsMap, ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { ABILITIES, canRound, has, kindOf, type Caps, type Family } from "./capabilities";
import { isNoteSheet, labelOf } from "./containers";
import type { Engine } from "./engine";
import { fxOf, withFx, type Fx } from "./effects";
import type { Run } from "./runs";
import "./typefaces";
import { commit } from "./geometry";
import { isHiddenBox, shapeOf } from "./shapes";
import { isNoteDecoration } from "./sticky-note";

/**
 * A look: how something is styled, apart from what it is. It is a fixed list of properties, so
 * copying one never carries over an identity, a group, a frame, a link, a lock or any custom data.
 */
export interface Look {
  shape?: {
    strokeColor: string;
    backgroundColor: string;
    fillStyle: string;
    strokeWidth: number;
    strokeStyle: string;
    roughness: number;
    /** Corner radius: 0 for square. */
    radius: number;
  };
  text?: { strokeColor: string; fontSize: number; fontFamily: number; lineHeight: number; textAlign: string };
  heads?: { start: string | null; end: string | null };
  /** Gradient, shadow, line style, picture look and text effects. Not the shape a picture is cut to. */
  fx?: Fx;
  textFx?: Fx["text"];
  opacity: number;
  /** What it was taken from. Styles saved before this was kept don't say (see `familiesOf`). */
  family?: Family;
}

/**
 * What a style is for. An older one is placed by what only that kind has: arrowheads, words, corners.
 * One that could be from a shape, a line or a drawing is offered for all three rather than guessed.
 */
export function familiesOf(look: Look): readonly Family[] {
  if (look.family) return [look.family];
  if (!look.shape) return ["text"];
  if (look.heads) return ["line"];
  // 0 and 32 are what the engine gives every path, too.
  if (look.text || look.fx?.corners || (look.shape.radius !== 0 && look.shape.radius !== 32)) return ["shape"];
  return ["shape", "line", "draw"];
}

/** The style of a text's letters, also of one inside a shape. */
export const textLookOf = (t: ExcalidrawElement): Look | null => lookOf([{ ...t, containerId: null } as ExcalidrawElement], []);

/** Whether a text has a style already: everything the style decides, and its effects. */
export function wears(text: Look, style: Look) {
  const has = text.text as Record<string, unknown> | undefined;
  return !!has && Object.entries(style.text ?? {}).every(([k, v]) => has[k] === v) && style.opacity === text.opacity && JSON.stringify(text.textFx) === JSON.stringify(style.textFx);
}

/**
 * A style picked before writing: the engine starts the text with its colour, size, typeface and
 * alignment, and this is the rest of it, given as the writing starts. Null when there is no more.
 */
export function restOf(style: Look, t: ExcalidrawTextElement): Look | null {
  const { strokeColor, fontSize, fontFamily, textAlign, opacity } = t;
  // Another typeface was picked since: its own line height stays.
  const lineHeight = fontFamily === style.text?.fontFamily ? style.text.lineHeight : t.lineHeight;
  if (!style.textFx && !style.fx?.shadow && lineHeight === t.lineHeight) return null;
  return { ...style, text: { strokeColor, fontSize, fontFamily, textAlign, lineHeight }, opacity };
}

type Els = readonly ExcalidrawElement[];

/** The look of the first thing selected: a shape with its text, or a text on its own. */
export function lookOf(selected: Els, all: Els): Look | null {
  const source = selected.find((e) => ABILITIES[kindOf(e)].acts.includes("copyStyle") && !(e.type === "text" && e.containerId));
  if (!source) return null;
  const { family } = ABILITIES[kindOf(source)];
  const text = source.type === "text" ? source : labelOf(source, new Map(all.map((e) => [e.id, e])));
  const fx = { ...fxOf(source) };
  delete fx.shape;
  delete fx.text;
  // Which words are bold belongs to the words, not to the style.
  const textFx = text && { ...fxOf(text)?.text, runs: undefined };
  return {
    ...(Object.keys(fx).length ? { fx } : {}),
    ...(textFx && Object.values(textFx).some(Boolean) ? { textFx: JSON.parse(JSON.stringify(textFx)) } : {}),
    ...(source.type === "text"
      ? {}
      : {
          shape: {
            strokeColor: source.strokeColor,
            backgroundColor: source.backgroundColor,
            fillStyle: source.fillStyle,
            strokeWidth: source.strokeWidth,
            strokeStyle: source.strokeStyle,
            roughness: source.roughness,
            radius: !source.roundness ? 0 : source.roundness.type === 3 ? (source.roundness.value ?? 32) : 32,
          },
        }),
    ...(text ? { text: { strokeColor: text.strokeColor, fontSize: text.fontSize, fontFamily: text.fontFamily, lineHeight: text.lineHeight, textAlign: text.textAlign } } : {}),
    ...(source.type === "arrow" ? { heads: { start: source.startArrowhead, end: source.endArrowhead } } : {}),
    opacity: source.opacity,
    // A note and a text box are saved as their words, but copied whole.
    family: source.type === "text" ? "text" : family === "text" ? "shape" : family!,
  };
}

/** What "Save style" keeps of a selection: for a text, a note or a text box, the style of its words. */
export function styleToSave({ family, subjects }: Caps, all: Els): Look | null {
  if (!family) return null;
  return family === "text" ? (subjects[0].texts[0] ? textLookOf(subjects[0].texts[0]) : null) : lookOf([subjects[0].e], all);
}

/** What a look changes on one element; null when it has nothing to say about it. */
export function lookFor(e: ExcalidrawElement, look: Look): Record<string, unknown> | null {
  const plain = plainLookFor(e, look);
  if (!plain || isNoteSheet(e)) return plain;
  const { fx, textFx } = look;
  const bound = e.type === "text" && !!e.containerId;
  const change: Partial<Fx> =
    e.type === "text"
      ? { ...(look.text ? { text: textWith(textFx, fxOf(e)?.text?.runs) } : {}), ...(bound ? {} : { shadow: fx?.shadow }) }
        : {
            ...(whole(look) && has(e, "shadow") ? { shadow: fx?.shadow } : {}),
            ...(look.family !== "draw" && has(e, "lineStyle") ? { line: fx?.line } : {}),
            ...(whole(look) && has(e, "gradient") ? { gradient: fx?.gradient } : {}),
            ...(whole(look) && canRound(e) ? { corners: fx?.corners } : {}),
          };
  // Only the effects are touched in what we keep beside an element, and only if there are any.
  return fxOf(e) || Object.values(change).some(Boolean) ? { ...plain, customData: withFx(e, change) } : plain;
}
/** A line or a drawing has no fill, corners or shadow to give: what the other thing has of them stays. */
const whole = (look: Look) => look.family !== "line" && look.family !== "draw";
const textWith = (style: Fx["text"], runs: Run[] | undefined) => (style || runs ? { ...style, ...(runs ? { runs } : {}) } : undefined);
function plainLookFor(e: ExcalidrawElement, look: Look): Record<string, unknown> | null {
  // Pictures, frames, highlights and blocks take no style; a shape's decoration follows the shape.
  if (e.locked || !(kindOf(e) === "part" || ABILITIES[kindOf(e)].acts.includes("copyStyle"))) return null;
  const { shape, text, heads, opacity } = look;
  if (e.type === "text") {
    if (text) return { ...text, opacity };
    // A shape without words still has a colour to give to free text.
    return shape && !e.containerId && shape.strokeColor !== "transparent" ? { strokeColor: shape.strokeColor, opacity } : null;
  }
  if (!shape) return null;
  // A note stays a note: it takes the paper, not the line around it.
  if (isNoteSheet(e)) return { ...(whole(look) && shape.backgroundColor !== "transparent" ? { backgroundColor: shape.backgroundColor, fillStyle: shape.fillStyle } : {}), opacity };
  const { radius, backgroundColor, fillStyle, strokeStyle, roughness, ...rest } = shape;
  const line = { ...rest, ...(look.family !== "draw" && has(e, "lineStyle") ? { strokeStyle, roughness } : {}) };
  // Something with no line of its own (a note) would make a line or an arrow disappear.
  if (line.strokeColor === "transparent" && ["arrow", "line", "freedraw"].includes(e.type)) line.strokeColor = e.strokeColor;
  return {
    ...line,
    ...(whole(look) && has(e, "fill") ? { backgroundColor, fillStyle } : {}),
    ...(!whole(look) ? {} : canRound(e) ? { roundness: radius ? { type: 3, value: radius } : null } : e.type === "diamond" ? { roundness: radius ? { type: 2 } : null } : {}),
    ...(e.type === "arrow" && heads ? { startArrowhead: heads.start, endArrowhead: heads.end } : {}),
    opacity,
  };
}

const FAMILY = Object.fromEntries(Object.entries(FONT_FAMILY).map(([name, id]) => [id, name]));

export const loadFace = async ({ text }: Look) => void (text && (await document.fonts.load(`${text.fontSize}px "${FAMILY[text.fontFamily]}"`).catch(() => {})));

/** The last style asked for each element: a typeface that loads slowly must not put an older one back. */
const asked = new Map<string, symbol>();

/** Gives these elements, with the texts inside them, a look. One undo step. */
export async function applyLook(engine: Engine, ids: ReadonlySet<string>, look: Look) {
  const { api } = engine;
  const turn = Symbol();
  const all = api.getSceneElements().filter((e) => ids.has(e.id) || (e.type === "text" && e.containerId && ids.has(e.containerId)));
  for (const e of all) asked.set(e.id, turn);
  // The typeface must be here before anything is measured with it.
  await loadFace(look);
  const mine = new Set(all.flatMap((e) => (asked.get(e.id) === turn ? [e.id] : [])));
  for (const id of mine) asked.delete(id);
  // The engine makes one undo step of a text when its editor closes; a style given meanwhile belongs to it.
  const writing = api.getAppState().editingTextElement?.id;
  return putLook(engine, mine, look, !writing || !mine.has(writing));
}

/** The same at once, for exactly these. Without `done` it is part of the undo step that comes next. */
export function putLook(engine: Engine, ids: ReadonlySet<string>, look: Look, done: boolean) {
  const map = engine.app.scene.getNonDeletedElementsMap() as ElementsMap;
  const changed: ExcalidrawElement[] = [];
  for (const e of engine.api.getSceneElements()) {
    if (!ids.has(e.id)) continue;
    // The hidden text box of a library shape says nothing itself, but its text does.
    const change = lookFor(e, look);
    if (!change) continue;
    changed.push(e);
    const { x, width } = e;
    mutateElement(e, change as { opacity: number }, false);
    if (e.type !== "text") continue;
    const t = e as ExcalidrawTextElement;
    drawlithEngine.redrawTextBoundingBox(t, t.containerId ? (map.get(t.containerId) ?? null) : null, map, false);
    if (!t.containerId && t.autoResize && t.textAlign !== "left") mutateElement(t, { x: x + (width - t.width) / (t.textAlign === "center" ? 2 : 1) }, false);
  }
  if (changed.length) commit(engine, done, changed.map((e) => ({ ...e })));
  return changed.length;
}

/** What a click there gives the style to: the thing under the pointer, or the smallest shape around it. */
export function lookTargets(hit: ExcalidrawElement | null, x: number, y: number, all: Els): ExcalidrawElement[] {
  const inside = (e: ExcalidrawElement) => x >= e.x && x <= e.x + e.width && y >= e.y && y <= e.y + e.height;
  let e = hit && !isNoteDecoration(hit) ? hit : null;
  if (!e) e = all.filter((c) => c.type !== "frame" && c.type !== "arrow" && c.type !== "line" && c.type !== "freedraw" && !isNoteDecoration(c) && inside(c)).sort((a, b) => a.width * a.height - b.width * b.height)[0] ?? null;
  if (e?.type === "text" && e.containerId) e = all.find((c) => c.id === (e as ExcalidrawTextElement).containerId) ?? e;
  if (!e) return [];
  // A library shape is several elements in one group: its outline, its decoration and its text box.
  const g = e.groupIds[0];
  const group = g ? all.filter((c) => c.groupIds[0] === g) : [];
  return group.some((c) => shapeOf(c) || isHiddenBox(c)) ? group : [e];
}

// ---------------------------------------------------------------------------
// The style copied last. Styles you saved are assets (see assets.ts).

const COPIED = "drawlith:copied-style";

/** A look from storage, or null if it isn't one. */
export function readLook(raw: unknown): Look | null {
  const r = raw as Look | null;
  if (!r || typeof r !== "object" || typeof r.opacity !== "number") return null;
  const s = r.shape;
  const t = r.text;
  if (s && ![s.strokeColor, s.backgroundColor, s.fillStyle, s.strokeStyle].every((v) => typeof v === "string")) return null;
  if (s && ![s.strokeWidth, s.roughness, s.radius].every(Number.isFinite)) return null;
  if (t && !([t.strokeColor, t.textAlign].every((v) => typeof v === "string") && [t.fontSize, t.fontFamily, t.lineHeight].every(Number.isFinite))) return null;
  if (!s && !t) return null;
  // A family this version doesn't know is no family.
  return !r.family || (r.family === "text" ? t : s && ["shape", "line", "draw"].includes(r.family)) ? r : { ...r, family: undefined };
}
function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}
export const copiedLook = () => readLook(read(COPIED));
export const copyLook = (look: Look) => localStorage.setItem(COPIED, JSON.stringify(look));
