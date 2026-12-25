import { drawlithEngine, FONT_FAMILY, mutateElement } from "@excalidraw/excalidraw";
import type { ElementsMap, ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { isNoteSheet, labelOf } from "./containers";
import type { Engine } from "./engine";
import { canRound } from "./finish";
import { fxOf, withFx, type Fx } from "./effects";
import type { Run } from "./runs";
import "./typefaces";
import { commit } from "./geometry";
import { isHiddenBox, shapeOf, takesFill } from "./shapes";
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
}

type Els = readonly ExcalidrawElement[];

/** The look of the first thing selected: a shape with its text, or a text on its own. */
export function lookOf(selected: Els, all: Els): Look | null {
  const source = selected.find((e) => !isNoteDecoration(e) && !isHiddenBox(e) && e.type !== "frame" && e.type !== "magicframe" && !(e.type === "text" && e.containerId));
  if (!source) return null;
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
  };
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
      : e.type === "image"
        ? { shadow: fx?.shadow, ...(look.shape && !fx?.picture ? {} : { picture: fx?.picture }) }
        : { shadow: fx?.shadow, line: fx?.line, ...(takesFill(e) ? { gradient: fx?.gradient } : {}), ...(canRound(e) ? { corners: fx?.corners } : {}) };
  // Only the effects are touched in what we keep beside an element, and only if there are any.
  return fxOf(e) || Object.values(change).some(Boolean) ? { ...plain, customData: withFx(e, change) } : plain;
}
const textWith = (style: Fx["text"], runs: Run[] | undefined) => (style || runs ? { ...style, ...(runs ? { runs } : {}) } : undefined);
function plainLookFor(e: ExcalidrawElement, look: Look): Record<string, unknown> | null {
  if (e.locked || isNoteDecoration(e) || isHiddenBox(e) || e.type === "frame" || e.type === "magicframe") return null;
  const { shape, text, heads, opacity } = look;
  if (e.type === "text") {
    if (text) return { ...text, opacity };
    // A shape without words still has a colour to give to free text.
    return shape && !e.containerId && shape.strokeColor !== "transparent" ? { strokeColor: shape.strokeColor, opacity } : null;
  }
  if (!shape) return null;
  if (e.type === "image") return { roundness: shape.radius ? { type: 3, value: shape.radius } : null, opacity };
  // A note stays a note: it takes the paper, not the line around it.
  if (isNoteSheet(e)) return { ...(shape.backgroundColor !== "transparent" ? { backgroundColor: shape.backgroundColor, fillStyle: shape.fillStyle } : {}), opacity };
  const { radius, backgroundColor, fillStyle, ...line } = shape;
  // Something with no line of its own (a note) would make a line or an arrow disappear.
  if (line.strokeColor === "transparent" && ["arrow", "line", "freedraw"].includes(e.type)) line.strokeColor = e.strokeColor;
  return {
    ...line,
    ...(takesFill(e) ? { backgroundColor, fillStyle } : {}),
    ...(canRound(e) ? { roundness: radius ? { type: 3, value: radius } : null } : e.type === "diamond" ? { roundness: radius ? { type: 2 } : null } : {}),
    ...(e.type === "arrow" && heads ? { startArrowhead: heads.start, endArrowhead: heads.end } : {}),
    opacity,
  };
}

const FAMILY = Object.fromEntries(Object.entries(FONT_FAMILY).map(([name, id]) => [id, name]));

/** Gives these elements, with the texts inside them, a look. One undo step. */
export async function applyLook(engine: Engine, ids: ReadonlySet<string>, look: Look) {
  // The typeface must be here before anything is measured with it.
  if (look.text) await document.fonts.load(`${look.text.fontSize}px "${FAMILY[look.text.fontFamily]}"`).catch(() => {});
  const map = engine.app.scene.getNonDeletedElementsMap() as ElementsMap;
  const changed: ExcalidrawElement[] = [];
  for (const e of engine.api.getSceneElements()) {
    if (!ids.has(e.id) && !(e.type === "text" && e.containerId && ids.has(e.containerId))) continue;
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
  if (changed.length) commit(engine, true, changed.map((e) => ({ ...e })));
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
// The style copied last and the styles you saved. shortcut: kept in this browser only, until they
// move to the account with personal assets.

const COPIED = "drawlith:copied-style";
const SAVED = "drawlith:styles";
export type SavedStyle = { id: string; name: string; look: Look };

/** A look from storage, or null if it isn't one. */
export function readLook(raw: unknown): Look | null {
  const r = raw as Look | null;
  if (!r || typeof r !== "object" || typeof r.opacity !== "number") return null;
  const s = r.shape;
  const t = r.text;
  if (s && ![s.strokeColor, s.backgroundColor, s.fillStyle, s.strokeStyle].every((v) => typeof v === "string")) return null;
  if (s && ![s.strokeWidth, s.roughness, s.radius].every(Number.isFinite)) return null;
  if (t && !([t.strokeColor, t.textAlign].every((v) => typeof v === "string") && [t.fontSize, t.fontFamily, t.lineHeight].every(Number.isFinite))) return null;
  return s || t ? r : null;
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

let saved: SavedStyle[] | null = null;
const listeners = new Set<() => void>();
const NONE: SavedStyle[] = [];
export const savedStyles = {
  get(): SavedStyle[] {
    const raw = read(SAVED);
    return (saved ??= Array.isArray(raw) ? raw.filter((s: SavedStyle) => s && typeof s.id === "string" && typeof s.name === "string" && readLook(s.look)) : NONE);
  },
  set(next: SavedStyle[]) {
    saved = next;
    localStorage.setItem(SAVED, JSON.stringify(next));
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  none: () => NONE,
};
