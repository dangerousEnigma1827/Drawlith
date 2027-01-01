import { newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { isHatched, isLightFill } from "./dark-canvas";

/**
 * Notes and text boxes are content containers: a sheet (a rectangle) with its own text (the
 * sheet's bound label), plus any number of further texts. A further text belongs to the container
 * when it is in the container's group: put there on purpose by writing inside the container
 * (double-click into it, then the Text tool, or its Add text action), never because it happens to
 * overlap. The group is the engine's own, so moving, duplicating, copying, deleting and undo keep a
 * container and its texts together, in every saved board and for every collaborator.
 *
 * Interaction: a click selects the whole container; a second click, a double-click, Enter or F2 edit
 * its text (a click on one of its texts edits that one); Escape after editing returns to the container.
 */

type Custom = { drawlithNote?: string; drawlithTextBox?: boolean } | undefined;
export const isNoteSheet = (e: ExcalidrawElement) => (e.customData as Custom)?.drawlithNote === "note";
export const isTextBox = (e: ExcalidrawElement) => !!(e.customData as Custom)?.drawlithTextBox;
export const isContainer = (e: ExcalidrawElement) => (isNoteSheet(e) || isTextBox(e)) && !e.isDeleted;

/** The container whose group an element is directly in (or the element itself, if it is one). */
export function containerOf(e: ExcalidrawElement, elements: Iterable<ExcalidrawElement>) {
  if (isContainer(e)) return e;
  const g = e.groupIds[0];
  if (!g) return null;
  for (const c of elements) if (c.groupIds[0] === g && isContainer(c)) return c;
  return null;
}

/** Everything that moves with a container: its group, or just it and its label when it has none. */
export function partsOf(c: ExcalidrawElement, elements: readonly ExcalidrawElement[]) {
  const g = c.groupIds[0];
  return elements.filter((e) => !e.isDeleted && (e.id === c.id || (g ? e.groupIds[0] === g : (e as ExcalidrawTextElement).containerId === c.id)));
}

/** The texts a container holds beyond its own label. */
export function membersOf(c: ExcalidrawElement, elements: readonly ExcalidrawElement[]) {
  const g = c.groupIds[0];
  if (!g) return [] as ExcalidrawTextElement[];
  return elements.filter((e): e is ExcalidrawTextElement => !e.isDeleted && e.type === "text" && !e.containerId && e.groupIds[0] === g);
}

export const labelOf = (c: ExcalidrawElement, byId: ReadonlyMap<string, ExcalidrawElement>) => {
  const id = c.boundElements?.find((b) => b.type === "text")?.id;
  const t = id ? byId.get(id) : undefined;
  return t && !t.isDeleted ? (t as ExcalidrawTextElement) : null;
};

/** The one container a selection is: exactly its parts, or the container on its own. */
export function selectedContainer(selected: readonly ExcalidrawElement[], elements: readonly ExcalidrawElement[]) {
  const c = selected.find(isContainer);
  if (!c) return null;
  const parts = new Set(partsOf(c, elements).map((e) => e.id));
  return selected.every((e) => parts.has(e.id)) ? c : null;
}

/** Inks Drawlith picks by itself; any other colour was chosen by someone and is kept. */
export const BOARD_INK = "#1b1d23";
const DARK_INK = "#1e1e1e";
const LIGHT_INK = "#f8f9fa";
const AUTO_INKS = new Set([BOARD_INK, DARK_INK, LIGHT_INK]);

/** A readable ink for text on this paper: dark on light, light on dark, the board's own on none or on a hatched one. */
export function inkFor(paper: string, fillStyle?: string) {
  const bg = paper.toLowerCase();
  if (isHatched({ fillStyle }) || bg === "transparent" || /^#[0-9a-f]{8}$/.test(bg)) return BOARD_INK;
  return isLightFill(bg) ? DARK_INK : LIGHT_INK;
}

/** Texts in a container that still have an automatic ink, given the ink for its (new) paper. */
export function reink(c: ExcalidrawElement, elements: readonly ExcalidrawElement[], paper = c.backgroundColor) {
  const ink = inkFor(paper, c.fillStyle);
  const byId = new Map(elements.map((e) => [e.id, e]));
  const texts = [labelOf(c, byId), ...membersOf(c, elements)].filter((t): t is ExcalidrawTextElement => !!t);
  return texts.filter((t) => AUTO_INKS.has(t.strokeColor.toLowerCase()) && t.strokeColor.toLowerCase() !== ink).map((t) => newElementWith(t, { strokeColor: ink }));
}

/** Where an added text goes: under everything already in the container, at its left padding. */
export function nextTextSpot(c: ExcalidrawElement, elements: readonly ExcalidrawElement[], pad: number) {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const texts = [labelOf(c, byId), ...membersOf(c, elements)].filter((t): t is ExcalidrawTextElement => !!t && !!t.originalText.trim());
  const bottom = Math.max(c.y + pad, ...texts.map((t) => t.y + t.height + 8));
  return { x: c.x + pad, y: bottom };
}
