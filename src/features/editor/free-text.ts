import { newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { fontOf, placeText, rewrap, textRoom, widthOf } from "./autosize";
import { isContainer } from "./containers";
import { curveOf } from "./effects";
import { roomFor, shapeParts } from "./shapes";

/**
 * Text and the shape around it are two things. The engine ties a text written in a shape to it (the
 * text's `containerId`), and then selects, moves, colours, resizes and deletes the two as one. Here
 * that tie is only for things that are one on purpose:
 * - notes and text boxes (see containers.ts), and the label of an arrow, which sits in its line;
 * - a text someone put in a shape themselves, with "Put text in shape" or "Put text in a box";
 * - a use of a saved component.
 *
 * One rule, for every shape the engine has or gets: writing in a shape makes a free text over it
 * (the engine asks `bindsText` and `newTextIn`, through scripts/patch-excalidraw.mjs), and a tie that
 * comes from anywhere else (older boards, templates, pasted drawings) is let go by `releaseTexts`.
 */

type Custom = { drawlithJoined?: boolean; drawlithPart?: { c?: string } } | undefined;
/** A text about to be put in a shape on purpose. Marked before it is, so nobody sees one without the other. */
export const joined = (t: ExcalidrawElement) => ({ ...t.customData, drawlithJoined: true });
const isJoined = (t: ExcalidrawElement) => !!((t.customData as Custom)?.drawlithJoined || (t.customData as Custom)?.drawlithPart?.c);

const holdsOwnText = (c: ExcalidrawElement) => c.type === "arrow" || isContainer(c);
type Found = { get(id: string): ExcalidrawElement | undefined };
/** Whether text written in this belongs to it. What still has a text tied to it was tied on purpose. */
export const bindsText = (c: ExcalidrawElement, all: Found) =>
  holdsOwnText(c) || !!c.boundElements?.some((b) => b.type === "text" && (all.get(b.id) as ExcalidrawTextElement | undefined)?.containerId === c.id);

/**
 * The group that only holds a library shape's own parts together, if it is in one. With anything else
 * in it, someone may have made it, and it is left alone.
 */
function ownGroup(c: ExcalidrawElement, elements: readonly ExcalidrawElement[]) {
  const g = c.groupIds[0];
  const parts = new Set(shapeParts(c, elements).map((e) => e.id));
  if (!parts.size) return undefined;
  const own = elements.every((e) => e.isDeleted || e.groupIds[0] !== g || e.id === c.id || parts.has(e.id) || (e.type === "text" && e.containerId === c.id));
  return own ? g : undefined;
}

/** The middle of the room a shape has for text, and how wide that is. */
export function middleOf(c: ExcalidrawElement, elements: readonly ExcalidrawElement[]) {
  const room = roomFor(c, shapeParts(c, elements));
  return { ...placeText(c, { width: 0, height: 0, textAlign: "center", verticalAlign: "middle" }, room), width: textRoom(c, room) };
}

/** The text being written in a shape: it stays around this point, and wraps at this width. */
let writing: { id?: string; x: number; y: number; width: number } | null = null;

/** The engine is starting a text in a shape: the groups the text is in, or undefined to leave it to the engine. */
export function newTextIn(c: ExcalidrawElement | null | undefined, centred: boolean, elements: readonly ExcalidrawElement[]) {
  writing = null;
  if (!c || bindsText(c, new Map(elements.map((e) => [e.id, e])))) return undefined;
  if (centred) writing = middleOf(c, elements);
  const own = ownGroup(c, elements);
  return c.groupIds.filter((g) => g !== own);
}

/** Keeps the text being written in a shape in its middle, wrapped to its width. Null when it already is. */
export function settleWriting(elements: readonly ExcalidrawElement[], editing: string | undefined, measure = widthOf): ExcalidrawTextElement | null {
  if (!writing) return null;
  writing.id ??= editing;
  const t = editing && writing.id === editing ? elements.find((e) => e.id === editing) : undefined;
  if (t?.type !== "text" || t.isDeleted) {
    writing = null;
    return null;
  }
  if (curveOf(t)) return null;
  const font = fontOf(t);
  const natural = Math.max(...t.originalText.split("\n").map((l) => measure(l, font)));
  const wraps = natural > writing.width;
  const size = wraps ? rewrap(t, writing.width, measure) : t.autoResize ? t : { width: natural, height: t.originalText.split("\n").length * t.fontSize * t.lineHeight, text: t.originalText };
  const next = { x: writing.x - size.width / 2, y: writing.y - size.height / 2, width: size.width, height: size.height, text: size.text, autoResize: !wraps };
  const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
  if (t.autoResize === next.autoResize && t.text === next.text && near(t.x, next.x) && near(t.y, next.y) && near(t.width, next.width) && near(t.height, next.height)) return null;
  return newElementWith(t, next);
}

/**
 * A change every device makes by itself. It must never win over one somebody made: where two have the
 * same version the lower nonce wins (see sync/merge.ts), so this takes one from the very top. And it is
 * worked out from what was there, so two devices that release the same text have the same revision
 * already and nothing to send each other.
 */
function byItself(was: ExcalidrawElement, updates: object): ExcalidrawElement {
  const versionNonce = 2 ** 31 - 2 ** 20 + Math.floor(was.versionNonce / 2 ** 11);
  return { ...newElementWith(was, updates), versionNonce, updated: was.updated };
}

/**
 * Elements to replace so that no text is tied to a shape by accident; null when none is. Only the tie
 * goes: place, angle, lines, words and style stay, and doing it again changes nothing.
 */
export function releaseTexts(elements: readonly ExcalidrawElement[], editing?: string): ExcalidrawElement[] | null {
  let map: Map<string, ExcalidrawElement> | undefined;
  const get = (id: string) => (map ??= new Map(elements.map((e) => [e.id, e]))).get(id);
  const changed: ExcalidrawElement[] = [];
  const freed = new Set<string>();
  for (const t of elements) {
    // A blank label is a place someone may be about to write in: it is let go once it has words.
    if (t.type !== "text" || !t.containerId || t.isDeleted || t.id === editing || isJoined(t) || !t.originalText.trim()) continue;
    const c = get(t.containerId);
    if (!c || c.isDeleted || holdsOwnText(c)) continue;
    freed.add(t.id);
    const own = ownGroup(c, elements);
    // Lines the shape broke stay where they are broken.
    changed.push(byItself(t, { containerId: null, groupIds: t.groupIds.filter((g) => g !== own), autoResize: t.text === t.originalText }));
  }
  for (const c of elements) {
    if (c.isDeleted || holdsOwnText(c)) continue;
    // Also what is left of a tie when only its text's half of a release came through.
    const loose = (b: { id: string; type: string }) => {
      if (b.type !== "text" || b.id === editing) return false;
      const t = get(b.id);
      return freed.has(b.id) || (t?.type === "text" && !t.isDeleted && t.containerId !== c.id);
    };
    if (c.boundElements?.some(loose)) changed.push(byItself(c, { boundElements: c.boundElements.filter((b) => !loose(b)) }));
  }
  return changed.length ? changed : null;
}
