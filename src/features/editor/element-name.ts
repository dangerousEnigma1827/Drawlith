import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { isCodeOnly, isRichBlock, richOf } from "@/features/docs/rich-flatten";
import { isTextBox } from "./containers";
import { isHiddenBox, shapeLabel } from "./shapes";
import { selectedNote } from "./sticky-note";

/** What things on the board are called, wherever Drawlith names them. */
export const TYPE_NAMES: Record<string, string> = {
  rectangle: "Rectangle",
  diamond: "Diamond",
  ellipse: "Ellipse",
  arrow: "Arrow",
  line: "Line",
  freedraw: "Drawing",
  text: "Text",
  image: "Image",
  frame: "Frame",
  magicframe: "Frame",
  embeddable: "Embed",
  iframe: "Embed",
};

export const nameOfElement = (e: ExcalidrawElement) =>
  isTextBox(e) ? "Text box" : isRichBlock(e) ? (isCodeOnly(richOf(e)!.doc) ? "Code block" : "Rich text") : (shapeLabel(e) ?? TYPE_NAMES[e.type] ?? "Item");

/** The library shape a selection is, when it is exactly one (its outline and decoration). */
export function oneShape(sel: readonly ExcalidrawElement[]) {
  const lead = sel.find((e) => shapeLabel(e));
  if (!lead) return undefined;
  const group = lead.groupIds[0];
  return sel.length === 1 || (group && sel.every((e) => e.groupIds[0] === group)) ? lead : undefined;
}

/** The selection in a few words, for a screen reader. */
export function nameOfSelection(selected: readonly ExcalidrawElement[]) {
  const sel = selected.filter((e) => !isHiddenBox(e));
  if (!sel.length) return "";
  if (selectedNote(sel)) return "Sticky note";
  const shape = oneShape(sel);
  return shape ? shapeLabel(shape)! : sel.length === 1 ? nameOfElement(sel[0]) : `${sel.length} items`;
}
