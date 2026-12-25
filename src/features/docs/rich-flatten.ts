import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawEmbeddableElement } from "@excalidraw/excalidraw/element/types";
import type { JSONContent } from "@tiptap/core";
import { wrap } from "@/features/editor/autosize";
import type { Mark, Run } from "@/features/editor/runs";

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

type Line = { text: string; size: number; family: number; runs: Run[] };
const FONT = { body: 6, code: 3 } as const;
/** Height of a code block's header bar on the board (doc.css .code-head). */
const CODE_HEAD = 34;

const hex = (c: unknown) => typeof c === "string" && /^#[0-9a-f]{3,8}$/i.test(c);
function linesOf(doc: JSONContent): Line[] {
  const out: Line[] = [];
  const text = (n: JSONContent): string => (n.type === "text" ? (n.text ?? "") : n.type === "hardBreak" ? "\n" : n.type === "inlineMath" ? String(n.attrs?.latex ?? "") : (n.content ?? []).map(text).join(""));
  const MARK: Record<string, (a: Record<string, unknown>) => Mark> = {
    bold: () => ({ b: true }),
    italic: () => ({ i: true }),
    underline: () => ({ u: true }),
    strike: () => ({ s: true }),
    link: () => ({ u: true, c: "#1971c2" }),
    textStyle: (a) => (hex(a.color) ? { c: a.color as string } : {}),
    highlight: (a) => ({ h: hex(a.color) ? (a.color as string) : "#ffec99" }),
    code: () => ({ h: "#eef0f3" }),
  };
  /** One line, or paragraph, with the formatting of its words. */
  const push = (prefix: string, n: JSONContent, size: number, all: Mark = {}) => {
    let words = prefix;
    const runs: Run[] = [];
    for (const c of n.content ?? []) {
      const from = words.length;
      words += text(c);
      const mark: Mark = Object.assign({ ...all }, ...(c.marks ?? []).map((m) => MARK[m.type]?.(m.attrs ?? {}) ?? {}));
      if (Object.keys(mark).length) runs.push({ from, to: words.length, mark });
    }
    out.push({ text: words, size, family: FONT.body, runs });
  };
  const walk = (n: JSONContent, prefix = "") => {
    switch (n.type) {
      case "heading": {
        const level = Number(n.attrs?.level ?? 1);
        push(prefix, n, level === 1 ? 26 : level === 2 ? 21 : 18, { b: true });
        return;
      }
      case "paragraph":
        push(prefix, n, 16);
        return;
      case "codeBlock":
        for (const l of text(n).split("\n")) out.push({ text: l, size: 14, family: FONT.code, runs: [] });
        return;
      case "blockMath":
        out.push({ text: String(n.attrs?.latex ?? ""), size: 16, family: FONT.code, runs: [] });
        return;
      case "horizontalRule":
        out.push({ text: "———", size: 16, family: FONT.body, runs: [] });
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
    const doc = richOf(e)!.doc;
    // A code-only block is drawn as its code panel: light surface, header bar, code where it sits on the board.
    const code = isCodeOnly(doc) ? doc.content![0] : null;
    const inset = code ? 16 : 18;
    const width = e.width - inset * 2;
    const texts: unknown[] = [];
    const parts: unknown[] = [];
    let y = e.y + (code ? CODE_HEAD + 12 : PAD_Y);
    if (code) {
      parts.push({ type: "rectangle", x: e.x, y: e.y, width: e.width, height: CODE_HEAD, angle: e.angle, backgroundColor: "#eef0f3", fillStyle: "solid", strokeColor: "#dfe1e6", strokeWidth: 1, roughness: 0, roundness: null, groupIds: e.groupIds, frameId: e.frameId });
      const name = String(code.attrs?.filename ?? "").trim();
      if (name) texts.push({ type: "text", x: e.x + 12, y: e.y + 9, text: name, fontSize: 12.5, fontFamily: FONT.body, strokeColor: "#6e7781", groupIds: e.groupIds, frameId: e.frameId });
    }
    for (const line of linesOf(doc)) {
      const font = `${line.size}px ${FAMILY_NAME[line.family]}`;
      const measure = (s: string) => {
        measureCtx!.font = font;
        return measureCtx!.measureText(s).width;
      };
      const wrapped = wrap(line.text, width, measure).join("\n");
      const h = wrapped.split("\n").length * line.size * 1.25;
      if (line.text.trim()) texts.push({ type: "text", x: e.x + inset, y, text: wrapped, originalText: line.text, fontSize: line.size, fontFamily: line.family, ...(line.runs.length ? { customData: { drawlithFx: { text: { runs: line.runs } } } } : {}), strokeColor: "#1b1d23", groupIds: e.groupIds, frameId: e.frameId });
      y += h + line.size * 0.4;
    }
    const card = code
      ? { type: "rectangle", x: e.x, y: e.y, width: e.width, height: e.height, angle: e.angle, backgroundColor: "#f6f7f9", fillStyle: "solid", strokeColor: "#dfe1e6", strokeWidth: 1, roughness: 0, roundness: { type: 3, value: 8 }, groupIds: e.groupIds, frameId: e.frameId }
      : { type: "rectangle", x: e.x, y: e.y, width: e.width, height: e.height, angle: e.angle, backgroundColor: e.backgroundColor, fillStyle: e.fillStyle, strokeColor: e.strokeColor, strokeWidth: e.strokeWidth, strokeStyle: e.strokeStyle, roughness: 0, roundness: { type: 3, value: 10 }, groupIds: e.groupIds, frameId: e.frameId };
    out.push(...(convertToExcalidrawElements([card, ...parts, ...texts] as never) as unknown as T[]));
  }
  return out;
}
