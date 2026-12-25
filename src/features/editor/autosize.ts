import { FONT_FAMILY, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { AppState } from "@excalidraw/excalidraw/types";
import { containerOf, membersOf } from "./containers";
import "./typefaces";
import { fontMark } from "./effects";

/**
 * Shapes that fit their text. A rectangle with a label grows as you type (wider up to `maxW`,
 * then taller, wrapping), shrinks back as text goes (never below `minW` × `minH`: zero for a
 * plain rectangle, so it hugs its text), and keeps its padding. The setting lives on the shape (`customData.drawlithFit`), so it syncs and exports:
 * an object means "fit", `false` means the size is fixed, absent means not decided yet.
 */
export type Fit = { minW: number; minH: number; maxW: number };

/** The engine's text padding inside shapes; scripts/patch-excalidraw.mjs sets the same value. */
export const PAD = 12;
/** How wide a shape grows before its text starts wrapping. */
export const WRAP_AT = 480;
/** How far a sticky note's shadow sits below it. */
export const SHADOW_DROP = 3;

type Custom = { drawlithFit?: Fit | false } | undefined;
export const fitOf = (e: ExcalidrawElement) => (e.customData as Custom)?.drawlithFit;
// A shape's hidden text box keeps the shape's size, so it never fits its text.
export const canFit = (e: ExcalidrawElement) =>
  e.type === "rectangle" && !!e.boundElements?.some((b) => b.type === "text") && !(e.customData as { drawlithHidden?: boolean } | undefined)?.drawlithHidden;
/** Fit a shape exactly around its text, from its current width up to the wrap width. */
export const hugging = (e: ExcalidrawElement): Fit => ({ minW: 0, minH: 0, maxW: Math.max(e.width, WRAP_AT) });

// ---------------------------------------------------------------------------
// Measuring with the real font, the way the engine does (canvas advance widths).

const FAMILY = Object.fromEntries(Object.entries(FONT_FAMILY).map(([name, id]) => [id, name]));
let ctx: CanvasRenderingContext2D | null = null;
export const fontOf = (t: Pick<ExcalidrawTextElement, "fontSize" | "fontFamily" | "customData">) => `${t.fontSize}px ${FAMILY[t.fontFamily] ?? "sans-serif"}, Segoe UI Emoji${fontMark(t)}`;
export function widthOf(line: string, font: string) {
  ctx ??= document.createElement("canvas").getContext("2d")!;
  ctx.font = font;
  return ctx.measureText(line).width;
}

/** Greedy word wrap, breaking long words by character: the same rule the engine uses. */
export function wrap(text: string, maxWidth: number, measure: (s: string) => number) {
  const out: string[] = [];
  for (const line of text.split("\n")) {
    if (measure(line) <= maxWidth) {
      out.push(line);
      continue;
    }
    let cur = "";
    for (const token of line.split(/(\s+)/).filter(Boolean)) {
      if (/^\s+$/.test(token) || measure(cur + token) <= maxWidth) {
        cur += token;
        continue;
      }
      if (cur) out.push(cur.trimEnd());
      cur = "";
      for (const ch of Array.from(token)) {
        if (cur && measure(cur + ch) > maxWidth) {
          out.push(cur);
          cur = "";
        }
        cur += ch;
      }
    }
    out.push(cur);
  }
  return out;
}

/** The size a shape needs for its text, and where the text sits inside it. */
export function layout(text: Pick<ExcalidrawTextElement, "originalText" | "fontSize" | "fontFamily" | "lineHeight" | "customData">, fit: Fit, measure?: (s: string) => number) {
  const font = fontOf(text);
  const m = measure ?? ((s: string) => widthOf(s, font));
  const natural = Math.max(0, ...text.originalText.split("\n").map(m));
  const inner = Math.min(Math.max(natural, fit.minW - 2 * PAD), Math.max(fit.maxW, fit.minW) - 2 * PAD);
  const w = Math.ceil(inner + 2 * PAD);
  const lines = wrap(text.originalText, w - 2 * PAD, m);
  const tw = Math.max(...lines.map(m));
  const th = lines.length * text.fontSize * text.lineHeight;
  return { w, h: Math.max(fit.minH, Math.ceil(th + 2 * PAD)), text: lines.join("\n"), tw, th };
}

/** A fixed-width text wrapped to a new width: its lines, width and height. */
export function rewrap(t: ExcalidrawTextElement, width: number) {
  const font = fontOf(t);
  const lines = wrap(t.originalText, width, (s) => widthOf(s, font));
  return { width, height: lines.length * t.fontSize * t.lineHeight, text: lines.join("\n") };
}

// ---------------------------------------------------------------------------

const resized = new Set<string>();

/**
 * Elements to replace so that every fitting shape you are working on matches its text, or null
 * if all fit already. Only shapes being edited or selected here are touched, so two people's
 * slightly different font metrics never fight over a shape.
 */
export function fitScene(elements: readonly ExcalidrawElement[], s: AppState): ExcalidrawElement[] | null {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const edited = s.editingTextElement;
  const editing = edited && "containerId" in edited ? (edited.containerId ?? null) : null;
  // Writing one of a container's further texts fits that container too.
  const holder = edited && !editing ? containerOf(byId.get(edited.id) ?? edited, elements)?.id : undefined;
  const scope = new Set([...Object.keys(s.selectedElementIds), ...(editing ? [editing] : []), ...(holder ? [holder] : [])]);
  const changed: ExcalidrawElement[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
  // A sticky note's shadow follows its sheet, fitted or not.
  const shadowTo = (c: ExcalidrawElement, rect: { x: number; y: number; width: number; height: number }) => {
    for (const sh of elements) {
      if (sh.isDeleted || !c.groupIds[0] || sh.groupIds[0] !== c.groupIds[0] || (sh.customData as { drawlithNote?: string } | undefined)?.drawlithNote !== "shadow") continue;
      const want = { x: rect.x, y: rect.y + SHADOW_DROP, width: rect.width, height: rect.height };
      if (!near(sh.x, want.x) || !near(sh.y, want.y) || !near(sh.width, want.width) || !near(sh.height, want.height)) changed.push(newElementWith(sh, want));
    }
  };

  for (const id of scope) {
    const c = byId.get(id);
    // shortcut: rotated shapes keep the engine's own sizing; fitting them would shift their centre.
    if (!c || c.isDeleted || !canFit(c) || c.angle) continue;
    let fit = fitOf(c);
    // Dragging a side sets the size you chose: that width from now on, at least that height.
    if (s.isResizing) {
      if (fit) resized.add(c.id);
      continue;
    }
    if (resized.delete(c.id) && fit) fit = { minW: c.width, minH: c.height, maxW: c.width };
    // A shape starts fitting the first time you write in it, and from then on hugs its text.
    // Notes (including ones made before fitting existed) keep their size and grow downwards.
    const custom = c.customData as { drawlithNote?: string; drawlithTextBox?: boolean } | undefined;
    const isNote = custom?.drawlithNote === "note";
    if (fit === undefined && editing === c.id) fit = isNote ? { minW: c.width, minH: c.height, maxW: c.width } : hugging(c);
    // Shapes fitted before hugging kept the size they were drawn at as a floor, so short text
    // never moved them. Writing in one now lets it follow the text; a width you dragged stays.
    else if (fit && editing === c.id && !isNote && !custom?.drawlithTextBox && fit.minW < fit.maxW && (fit.minW > 0 || fit.minH > 0)) fit = { minW: 0, minH: 0, maxW: fit.maxW };
    if (!fit) {
      shadowTo(c, c);
      continue;
    }

    const textId = c.boundElements!.find((b) => b.type === "text")!.id;
    const t = byId.get(textId) as ExcalidrawTextElement | undefined;
    const members = membersOf(c, elements);
    const hasLabel = !!t && !t.isDeleted && !!t.originalText;
    // An empty label keeps the shape as drawn, so a fresh rectangle doesn't collapse when you start.
    if (!hasLabel && !members.length) continue;
    const l = hasLabel ? layout(t, fit) : { w: Math.max(fit.minW, c.width), h: fit.minH, text: "", tw: 0, th: 0 };
    // Sideways the shape grows from the side its text is anchored to (centred text both ways);
    // downwards always from the top, as the engine grows it while typing. Centring vertically
    // too would chase the engine's own growth and walk the shape down the board.
    const align = hasLabel ? t.textAlign : "left";
    const cx = align === "left" ? c.x : align === "right" ? c.x + c.width - l.w : c.x + (c.width - l.w) / 2;
    const cy = c.y;
    const x = align === "left" ? cx + PAD : align === "right" ? cx + l.w - PAD - l.tw : cx + (l.w - l.tw) / 2;
    const y = !hasLabel ? cy + PAD : t.verticalAlign === "top" ? cy + PAD : t.verticalAlign === "bottom" ? cy + l.h - PAD - l.th : cy + (l.h - l.th) / 2;

    // Further texts: ones below the label move with its bottom edge, so a growing label never covers
    // them, and the container takes in all of them (a note only grows down; it wraps its texts).
    const was = hasLabel ? t.y + t.height : cy;
    const push = hasLabel ? y + l.th - was : 0;
    let w = l.w;
    let h = l.h;
    for (const m of members) {
      const my = m.y + (push && m.y >= was - 1 ? push : 0);
      const mx = m.x + (cx - c.x);
      if (!isNote) w = Math.max(w, Math.ceil(mx + m.width - cx + PAD));
      h = Math.max(h, Math.ceil(my + m.height - cy + PAD));
      if (!near(mx, m.x) || !near(my, m.y)) changed.push(newElementWith(m, { x: mx, y: my }));
    }

    const sameFit = JSON.stringify(fitOf(c)) === JSON.stringify(fit);
    if (!sameFit || !near(c.width, w) || !near(c.height, h) || !near(c.x, cx) || !near(c.y, cy)) {
      changed.push(newElementWith(c, { x: cx, y: cy, width: w, height: h, customData: { ...c.customData, drawlithFit: fit } }));
    }
    if (hasLabel && (t.text !== l.text || !near(t.x, x) || !near(t.y, y) || !near(t.width, l.tw) || !near(t.height, l.th))) {
      changed.push(newElementWith(t, { text: l.text, x, y, width: l.tw, height: l.th }));
    }
    shadowTo(c, { x: cx, y: cy, width: w, height: h });
  }
  return changed.length ? changed : null;
}
