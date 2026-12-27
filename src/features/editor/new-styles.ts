import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { NewKind, NewStyle, NewStyles, Preferences } from "@/lib/preferences";
import { DEFAULT_PEN, type Pen } from "./editor-ui";
import type { Look } from "./look";

/**
 * What new things start with: Drawlith's defaults, then your settings, then what you chose for that kind
 * with "Use for new shapes". Shapes, lines, drawings and text are apart, so a red box never makes red words.
 */
export const kindOfTool = (tool: string): NewKind =>
  tool === "freedraw" ? "draw" : tool === "arrow" || tool === "line" ? "line" : ["rectangle", "diamond", "ellipse"].includes(tool) || tool.startsWith("shape:") ? "shape" : "text"; // Without a drawing tool, only text can be started.

const settingsPen = (p: Preferences): Pen => ({ ...DEFAULT_PEN, roughness: p.style === "clean" ? 0 : 1, strokeWidth: p.strokeWidth, fontFamily: p.fontFamily, fontSize: p.fontSize });
export const penFor = (p: Preferences, kind: NewKind): Pen => ({ ...settingsPen(p), ...p.newStyles[kind] });

const LINE = ["strokeColor", "strokeWidth", "strokeStyle", "roughness", "opacity"] as const;
const PROPS: Record<NewKind, readonly (keyof NewStyle)[]> = {
  shape: [...LINE, "backgroundColor", "fillStyle", "roundness"],
  line: [...LINE, "roundness", "arrowType", "startArrowhead", "endArrowhead"],
  draw: ["strokeColor", "strokeWidth", "opacity", "backgroundColor", "fillStyle"],
  text: ["strokeColor", "opacity", "fontFamily", "fontSize", "textAlign"],
};

/** The parts of a style that a kind can start with. All of them are kept, so a setting changed later leaves what you chose alone. */
export const newStyleFrom = (kind: NewKind, style: NewStyle): NewStyle => Object.fromEntries(PROPS[kind].flatMap((k) => (style[k] !== undefined ? [[k, style[k]]] : [])));

/** What one thing on the board would give to new ones; null for what has no style to give (a picture, a note, a frame). */
export function styleOfElement(e: ExcalidrawElement): { kind: NewKind; style: NewStyle } | null {
  const c = e.customData as { drawlithNote?: string; drawlithTextBox?: boolean; drawlithHighlight?: boolean; drawlithShape?: string } | undefined;
  if (c?.drawlithNote || c?.drawlithTextBox || c?.drawlithHighlight) return null;
  const { strokeColor, backgroundColor, fillStyle, strokeWidth, strokeStyle, roughness, opacity } = e;
  const line = { strokeColor, strokeWidth, strokeStyle, roughness, opacity };
  const roundness = e.roundness ? "round" : "sharp";
  if (e.type === "text") return { kind: "text", style: { strokeColor, opacity, fontFamily: e.fontFamily, fontSize: e.fontSize, textAlign: e.textAlign } };
  if (e.type === "freedraw") return { kind: "draw", style: { strokeColor, strokeWidth, opacity, backgroundColor, fillStyle } };
  if (e.type === "arrow") return { kind: "line", style: { ...line, arrowType: "elbowed" in e && e.elbowed ? "elbow" : roundness, startArrowhead: e.startArrowhead, endArrowhead: e.endArrowhead } };
  // A library shape is a line too, but it is used as a shape. Its corners and an ellipse's say nothing.
  if (e.type === "line" && !c?.drawlithShape) return { kind: "line", style: { ...line, roundness } };
  if (["rectangle", "diamond", "ellipse", "line"].includes(e.type)) return { kind: "shape", style: { ...line, backgroundColor, fillStyle, ...(e.type === "rectangle" || e.type === "diamond" ? { roundness } : {}) } };
  return null;
}

/** Whether new things of a kind start like this already. */
export const startsLike = (p: Preferences, kind: NewKind, style: NewStyle) => {
  const now = penFor(p, kind) as NewStyle;
  return PROPS[kind].every((k) => style[k] === undefined || style[k] === now[k]);
};

/** Your styles with one kind's replaced; an empty one goes back to your settings. */
export function withNewStyle(all: NewStyles, kind: NewKind, style: NewStyle): NewStyles {
  const next = { ...all, [kind]: style };
  if (!Object.keys(style).length) delete next[kind];
  return next;
}

/**
 * The style of the next thing drawn. A choice made with a tool in hand is for one thing drawn with that
 * tool: it waits through a cancelled drawing, and goes when another drawing tool is taken. With any other
 * tool in hand the pen is what that kind starts with, so a choice for a box is never in the next text.
 */
export function createPen() {
  let choice: { tool: string; pen: Pen; look?: Look } | null = null;
  let base: { prefs: Preferences; kind: NewKind; pen: Pen } | null = null;
  return {
    with(p: Preferences, tool: string): Pen {
      if (choice?.tool === tool) return choice.pen;
      const kind = kindOfTool(tool);
      if (base?.prefs !== p || base.kind !== kind) base = { prefs: p, kind, pen: penFor(p, kind) };
      return base.pen;
    },
    /** Changing one property keeps the text style picked before it. */
    choose(tool: string, pen: Pen, look = choice?.tool === tool ? choice.look : undefined) {
      choice = { tool, pen, look };
    },
    /** The text style picked for the next text, of which the pen holds only a part. */
    look: () => (choice?.tool === "text" ? choice.look : undefined),
    picked(tool: string) {
      if (choice?.tool !== tool) choice = null;
    },
    made() {
      choice = null;
    },
  };
}
