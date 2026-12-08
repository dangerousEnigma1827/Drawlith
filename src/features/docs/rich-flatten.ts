import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawEmbeddableElement } from "@excalidraw/excalidraw/element/types";
import type { JSONContent } from "@tiptap/core";
import { wrap } from "@/features/editor/autosize";

/** A rich text block on the canvas is an "embeddable" element carrying its content in customData. */
export const BLOCK_LINK = "drawlith:richtext";
export const PAD_Y = 14;
type Rich = { doc: JSONContent; text: string };
export const richOf = (e: ExcalidrawElement) => (e.customData as { drawlithRich?: Rich } | undefined)?.drawlithRich;
/** A block holding nothing but code: it is drawn as the code panel itself, without a card around it. */
export const isCodeOnly = (doc: JSONContent) =>
  doc.content?.[0]?.type === "codeBlock" && doc.content.slice(1).every((n) => n.type === "paragraph" && !n.content?.length);
export const isRichBlock = (e: ExcalidrawElement): e is ExcalidrawEmbeddableElement => e.type === "embeddable" && !!richOf(e);

// ---------------------------------------------------------------------------
// Exports, thumbnails and previews draw elements, not DOM: rich blocks become a card with text.

type Line = { text: string; size: number; family: number; bold?: boolean };
const FONT = { body: 6, code: 3 } as const;

function linesOf(doc: JSONContent): Line[] {
  const out: Line[] = [];
  const text = (n: JSONContent): string => (n.type === "text" ? (n.text ?? "") : n.type === "hardBreak" ? "\n" : n.type === "inlineMath" ? String(n.attrs?.latex ?? "") : (n.content ?? []).map(text).join(""));
  const walk = (n: JSONContent, prefix = "") => {
    switch (n.type) {
      case "heading": {
        const level = Number(n.attrs?.level ?? 1);
        out.push({ text: prefix + text(n), size: level === 1 ? 26 : level === 2 ? 21 : 18, family: FONT.body, bold: true });
        return;
      }
      case "paragraph":
        out.push({ text: prefix + text(n), size: 16, family: FONT.body });
        return;
      case "codeBlock":
        for (const l of text(n).split("\n")) out.push({ text: l, size: 14, family: FONT.code });
        return;
      case "blockMath":
        out.push({ text: String(n.attrs?.latex ?? ""), size: 16, family: FONT.code });
        return;
      case "horizontalRule":
        out.push({ text: "———", size: 16, family: FONT.body });
        return;
      case "bulletList":
        (n.content ?? []).forEach((li) => (li.content ?? []).forEach((c, i) => walk(c, i === 0 ? `${prefix}• ` : `${prefix}   `)));
        return;
      case "orderedList":
        (n.content ?? []).forEach((li, k) => (li.content ?? []).forEach((c, i) => walk(c, i === 0 ? `${prefix}${k + 1}. ` : `${prefix}    `)));
        return;
      case "taskList":
        (n.content ?? []).forEach((li) => (li.content ?? []).forEach((c, i) => walk(c, i === 0 ? `${prefix}${li.attrs?.checked ? "☑" : "☐"} ` : `${prefix}   `)));
        return;
      case "blockquote":
      case "callout":
        (n.content ?? []).forEach((c) => walk(c, `${prefix}│ `));
        return;
      default:
        (n.content ?? []).forEach((c) => walk(c, prefix));
    }
  };
  walk(doc);
  return out;
}

let measureCtx: CanvasRenderingContext2D | null = null;
const FAMILY_NAME: Record<number, string> = { 6: "Nunito", 3: "Cascadia" };

/** The same board with every rich block drawn as a card of text, for anything that renders elements. */
export function flattenRichBlocks<T extends ExcalidrawElement>(elements: readonly T[]): T[] {
  if (!elements.some((e) => !e.isDeleted && isRichBlock(e))) return [...elements];
  measureCtx ??= document.createElement("canvas").getContext("2d");
  const out: T[] = [];
  for (const e of elements) {
    if (e.isDeleted || !isRichBlock(e)) {
      out.push(e);
      continue;
    }
    const width = e.width - 36;
    const texts: unknown[] = [];
    let y = e.y + PAD_Y;
    for (const line of linesOf(richOf(e)!.doc)) {
      const font = `${line.size}px ${FAMILY_NAME[line.family]}`;
      const measure = (s: string) => {
        measureCtx!.font = font;
        return measureCtx!.measureText(s).width;
      };
      const wrapped = wrap(line.text, width, measure).join("\n");
      const h = wrapped.split("\n").length * line.size * 1.25;
      if (line.text.trim()) texts.push({ type: "text", x: e.x + 18, y, text: wrapped, fontSize: line.size, fontFamily: line.family, strokeColor: "#1b1d23", groupIds: e.groupIds, frameId: e.frameId });
      y += h + line.size * 0.4;
    }
    const card = { type: "rectangle", x: e.x, y: e.y, width: e.width, height: e.height, angle: e.angle, backgroundColor: e.backgroundColor, fillStyle: e.fillStyle, strokeColor: e.strokeColor, strokeWidth: e.strokeWidth, strokeStyle: e.strokeStyle, roughness: 0, roundness: { type: 3, value: 10 }, groupIds: e.groupIds, frameId: e.frameId };
    out.push(...(convertToExcalidrawElements([card, ...texts] as never) as unknown as T[]));
  }
  return out;
}
