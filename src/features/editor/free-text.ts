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
/** Whether text written in this belongs to it. What still has a text tied to it was tied on purpose. */
export const bindsText = (c: ExcalidrawElement) => holdsOwnText(c) || !!c.boundElements?.some((b) => b.type === "text");

/** The groups a shape is in, without the one that only holds a library shape's own parts together. */
const outerGroups = (c: ExcalidrawElement, elements: readonly ExcalidrawElement[]) => (shapeParts(c, elements).length ? c.groupIds.slice(1) : c.groupIds);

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
  if (!c || bindsText(c)) return undefined;
  if (centred) writing = middleOf(c, elements);
  return [...outerGroups(c, elements)];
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

/** Elements to replace so that no text is tied to a shape by accident; null when none is. They look as they did. */
export function releaseTexts(elements: readonly ExcalidrawElement[], editing?: string): ExcalidrawElement[] | null {
  let byId: Map<string, ExcalidrawElement> | undefined;
  const changed = new Map<string, ExcalidrawElement>();
  for (const t of elements) {
    if (t.type !== "text" || !t.containerId || t.isDeleted || t.id === editing || isJoined(t)) continue;
    byId ??= new Map(elements.map((e) => [e.id, e]));
    const c = byId.get(t.containerId);
    if (!c || c.isDeleted || holdsOwnText(c)) continue;
    changed.set(
      t.id,
      newElementWith(t, {
        containerId: null,
        groupIds: [...outerGroups(c, elements)],
        // Lines the shape broke stay where they are broken.
        autoResize: t.text === t.originalText,
        // A label left blank was only a place to write.
        ...(t.originalText.trim() ? {} : { isDeleted: true }),
      }),
    );
    const holder = changed.get(c.id) ?? c;
    changed.set(c.id, newElementWith(holder, { boundElements: holder.boundElements?.filter((b) => b.id !== t.id) ?? null }));
  }
  return changed.size ? [...changed.values()] : null;
}
