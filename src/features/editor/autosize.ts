import { FONT_FAMILY, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { AppState } from "@excalidraw/excalidraw/types";
import { containerOf, isContainer, membersOf } from "./containers";
import "./typefaces";
import { fontMark } from "./effects";
import { lineStarts } from "./runs";
import { boxOnOutline, isHiddenBox, keepsProportions, roomFor, scalePart, shapeOf, shapeParts, type Room } from "./shapes";

/**
 * Shapes that fit their text, in one of three ways:
 * - auto: grows as you type (wider up to `maxW`, then taller, wrapping) and shrinks back as text
 *   goes, never below `minW` × `minH` (zero for a plain rectangle, so it hugs its text);
 * - keep: the same, but `minW` × `minH` is only ever scaled, so a circle stays a circle;
 * - fixed: never changes size. Text that doesn't fit starts at the top and runs past the bottom.
 *
 * The setting lives on the shape (`customData.drawlithFit`), so it syncs and exports. An object is
 * auto, or keep with `keep`. Fixed is `false` with `drawlithFixed`. Absent, or `false` alone (how
 * fixed was once stored), leaves the shape to the engine, which makes it taller for its text and
 * nothing else: older shapes stay like that until a mode is chosen for them.
 */
export type Fit = { minW: number; minH: number; maxW: number; keep?: boolean };
export type FitMode = "auto" | "keep" | "fixed";

/** The engine's text padding inside shapes; scripts/patch-excalidraw.mjs sets the same value. */
export const PAD = 12;
/** How wide a shape grows before its text starts wrapping. */
export const WRAP_AT = 480;
/** How far a sticky note's shadow sits below it. */
export const SHADOW_DROP = 3;

type Custom = { drawlithFit?: Fit | false; drawlithFixed?: boolean; /** Where text goes, in a shape that isn't clear all over. */ drawlithRoom?: Room } | undefined;
const customOf = (e: ExcalidrawElement) => e.customData as Custom;
export const fitOf = (e: ExcalidrawElement) => customOf(e)?.drawlithFit;
const HOLDS_TEXT = new Set(["rectangle", "ellipse", "diamond"]);
export const canFit = (e: ExcalidrawElement) => HOLDS_TEXT.has(e.type) && !!e.boundElements?.some((b) => b.type === "text");
const isPlain = (e: ExcalidrawElement) => e.type === "rectangle" && !isHiddenBox(e) && !customOf(e)?.drawlithRoom;
const isFixed = (e: ExcalidrawElement) => fitOf(e) === false && !!customOf(e)?.drawlithFixed;
export const modeOf = (e: ExcalidrawElement): FitMode => (isFixed(e) ? "fixed" : (fitOf(e) || undefined)?.keep ? "keep" : "auto");
/** The fit after you give a shape a size: that is its smallest, and as wide as it gets, from then on. */
export const resizedFit = (e: ExcalidrawElement): Fit => ({ minW: e.width, minH: e.height, maxW: e.width, ...(modeOf(e) === "keep" ? { keep: true } : {}) });

/** Shapes whose first text is being written, until fitScene decides how they fit it. */
const started = new Set<string>();
/**
 * Drawlith alone sizes this shape, so the engine must not (it asks through scripts/patch-excalidraw.mjs).
 * Plain rectangles that resize are not among these: the engine grows them and fitScene follows.
 */
export const holds = (e: ExcalidrawElement) => isFixed(e) || started.has(e.id) || (!!fitOf(e) && (modeOf(e) === "keep" || !isPlain(e)));
/** A shape is about to get its first text. True when it must keep the size it has until then. */
export function newLabel(e: ExcalidrawElement) {
  if (!HOLDS_TEXT.has(e.type) || (isPlain(e) && shapeOf(e)?.kind !== "predefined" && !holds(e))) return false;
  started.add(e.id);
  return true;
}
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

const [OPEN, CLOSE] = [String.raw`<\(\[\{`, String.raw`>\)\]\}.,:;!\?…\/`];
const CJK = String.raw`\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}｀＇＾〃〰〆＃＆＊＋－ー／＼＝｜￤〒￢￣`;
const [CJK_OPEN, CJK_CLOSE] = ["（［｛〈《｟｢「『【〖〔〘〚＜〝", "）］｝〉》｠｣」』】〗〕〙〛＞。．，、〟‥？！：；・〜〞"];
const JOINER = String.raw`(?:\p{Emoji_Modifier}|\uFE0F\u20E3?|[\u{E0020}-\u{E007E}]+\u{E007F})?`;
const FLAG = String.raw`\p{RI}\p{RI}`;
const EMOJI = String.raw`(?:${FLAG}|[\p{Extended_Pictographic}\p{Emoji_Presentation}]${JOINER}(?:\u200D(?:${FLAG}|\p{Emoji}${JOINER}))*)`;
const IS_EMOJI = new RegExp(EMOJI, "u");
/** Where a line may be broken: the engine's own rules, which its text on every board was wrapped by. */
const BREAKS = new RegExp(
  [
    `(${EMOJI})`,
    String.raw`(?=\s)|(?<=[\s\-])`,
    `(?<![${OPEN}${CJK_OPEN}])(?=[${CJK}￥￦￡￠＄])`,
    `(?<=[${CJK}])(?![\\-${CLOSE}${CJK_CLOSE}])`,
    `(?<![${OPEN}${CJK_OPEN}])(?=[${CJK_OPEN}])`,
    `(?<=[${CJK_CLOSE}])(?![${CJK_CLOSE}${CLOSE}])`,
    `(?<=[${CLOSE}])(?![${CLOSE}])(?=[${OPEN}])`,
  ].join("|"),
  "u",
);
/** A line in the pieces it can be broken into. */
export const tokens = (line: string) => line.split(BREAKS).filter(Boolean);

/**
 * Greedy word wrap, breaking long words by character. The only one there is: the engine wraps with it
 * too (scripts/patch-excalidraw.mjs), so a text has the same lines whoever measured it last.
 */
export function wrap(text: string, maxWidth: number, measure: (s: string) => number) {
  const out: string[] = [];
  for (const line of text.split("\n")) {
    if (measure(line) <= maxWidth) {
      out.push(line);
      continue;
    }
    let cur = "";
    for (const token of tokens(line)) {
      if (/^\s+$/.test(token) || measure(cur + token) <= maxWidth) {
        cur += token;
        continue;
      }
      if (cur) out.push(cur.trimEnd());
      cur = "";
      for (const ch of IS_EMOJI.test(token) ? [token] : Array.from(token)) {
        if (cur && measure(cur + ch) > maxWidth) {
          out.push(cur);
          cur = "";
        }
        cur += ch;
      }
    }
    // Spaces at the very end stay as far as there is room.
    while (/\s$/.test(cur) && measure(cur) > maxWidth) cur = cur.slice(0, -1);
    out.push(cur);
  }
  return out;
}

/**
 * How wide the open editor of a wrapped text is, so that the browser breaks it into the lines it has.
 * The browser measures a hair differently and breaks a line that only just fits. Any width from the
 * widest line up to where a line could take in the next word gives the same lines: this is the middle.
 */
export function writingWidth(t: Pick<ExcalidrawTextElement, "text" | "originalText" | "width" | "fontSize" | "fontFamily" | "customData">, measure = widthOf) {
  const font = fontOf(t);
  const lines = t.text.split("\n");
  const least = Math.max(...lines.map((l) => measure(l, font)));
  const starts = lineStarts(t.originalText, t.text);
  let most = Math.max(least, t.width) + 2 * t.fontSize;
  lines.slice(1).forEach((next, i) => {
    if (!starts || !next) return;
    const line = lines[i];
    const between = t.originalText.slice(starts[i] + line.length, starts[i + 1]);
    if (between.includes("\n")) return;
    // Inside a word broken by character, the next line could give just one.
    const last = Array.from(line).at(-1) ?? "";
    const [first, second] = tokens(last + next);
    const word = between ? tokens(next)[0] : first === last ? second : Array.from(next)[0];
    most = Math.min(most, measure(line + between + word, font));
  });
  return (least + Math.max(least, most)) / 2;
}

/** How far the letters of a font reach above the baseline: where the browser puts the top of a line's words. */
export function ascentOf(font: string) {
  widthOf("", font);
  return Math.round(ctx!.measureText("").fontBoundingBoxAscent);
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
export function rewrap(t: ExcalidrawTextElement, width: number, measure = widthOf) {
  const font = fontOf(t);
  const lines = wrap(t.originalText, width, (s) => measure(s, font));
  return { width, height: lines.length * t.fontSize * t.lineHeight, text: lines.join("\n") };
}

// ---------------------------------------------------------------------------
// Shapes Drawlith sizes itself: every shape in "keep" and "fixed", and all but rectangles in "auto".

const HALF = Math.SQRT1_2;
const sharesOf = (e: ExcalidrawElement, room = customOf(e)?.drawlithRoom): Room =>
  e.type === "ellipse" ? [(1 - HALF) / 2, (1 - HALF) / 2, HALF, HALF] : e.type === "diamond" ? [0.25, 0.25, 0.5, 0.5] : (room ?? [0, 0, 1, 1]);
/** Text always gets this much width, or a tiny shape would break it at every letter. */
const LEAST = 24;

/** The padded area for text in a w × h shape, from its corner. */
function areaOf([fx, fy, fw, fh]: Room, w: number, h: number) {
  const aw = Math.max(LEAST, fw * w - 2 * PAD);
  const ah = Math.max(0, fh * h - 2 * PAD);
  return { x: fx * w + (fw * w - aw) / 2, y: fy * h + (fh * h - ah) / 2, w: aw, h: ah, top: fy * h, full: fh * h };
}
type Area = ReturnType<typeof areaOf>;
/** Text may use up the padding; when it is taller than even that, it starts at the top and runs on below. */
const topIn = (a: Area, th: number, align: string) =>
  th > a.full || align === "top" ? a.y : Math.max(a.top, align === "bottom" ? a.y + a.h - th : a.y + (a.h - th) / 2);

/** What the engine wraps the text of a shape to. */
export const textRoom = (e: ExcalidrawElement, room?: Room) => areaOf(sharesOf(e, room), e.width, e.height).w;
/** Where the text of a shape goes. The engine turns a text about its own middle, so that is what turns with the shape. */
export function placeText(c: ExcalidrawElement, t: Pick<ExcalidrawTextElement, "width" | "height" | "textAlign" | "verticalAlign">, room?: Room) {
  const a = areaOf(sharesOf(c, room), c.width, c.height);
  const x = t.textAlign === "left" ? a.x : t.textAlign === "right" ? a.x + a.w - t.width : a.x + (a.w - t.width) / 2;
  const dx = x + t.width / 2 - c.width / 2;
  const dy = topIn(a, t.height, t.verticalAlign) + t.height / 2 - c.height / 2;
  const [cos, sin] = [Math.cos(c.angle), Math.sin(c.angle)];
  return { x: c.x + c.width / 2 + dx * cos - dy * sin - t.width / 2, y: c.y + c.height / 2 + dx * sin + dy * cos - t.height / 2 };
}
/** A fixed shape with more text than it has room for. */
export const spills = (c: ExcalidrawElement, t: ExcalidrawTextElement) => isFixed(c) && t.height > areaOf(sharesOf(c), c.width, c.height).full + 0.5;

const firstFit = (c: ExcalidrawElement, keep: boolean): Fit => ({ minW: c.width, minH: c.height, maxW: Math.max(c.width, Math.min(WRAP_AT, c.width * 2)), ...(keep ? { keep } : {}) });

/** A shape switched to a mode. What it has now is where the new mode starts from. */
export function withMode(c: ExcalidrawElement, mode: FitMode, elements: readonly ExcalidrawElement[], auto?: Fit): ExcalidrawElement {
  if (mode === modeOf(c) && holds(c)) return c;
  const parts = shapeParts(c, elements);
  const box = boxOnOutline(c, parts);
  const room = roomFor(box, parts) ?? customOf(c)?.drawlithRoom;
  const was = fitOf(c);
  // Leaving "keep", a shape can get as small again as it was drawn.
  const drawn = was && was.keep ? { minW: was.minW, minH: was.minH } : {};
  const fit = mode === "fixed" ? false : mode === "keep" ? firstFit(box, true) : (auto ?? (isPlain(box) && !room ? hugging(box) : { ...firstFit(box, false), ...drawn }));
  const customData: Record<string, unknown> = { ...c.customData, drawlithFit: fit, ...(room ? { drawlithRoom: room } : {}), drawlithFixed: true };
  if (mode !== "fixed") delete customData.drawlithFixed;
  return newElementWith(box, { customData } as never) as ExcalidrawElement;
}

/** The last scale worked out for a shape, so moving one doesn't measure its text again. */
const scales = new Map<string, { key: string; k: number }>();

/** The size a held shape takes for its text, and its lines. `members` are a container's further texts. */
export function sizeFor(c: ExcalidrawElement, t: ExcalidrawTextElement, fit: Fit | false, room?: Room, members: readonly ExcalidrawTextElement[] = [], measure?: (s: string) => number) {
  const font = fontOf(t);
  const known = new Map<string, number>();
  const m = (s: string) => {
    let w = known.get(s);
    if (w === undefined) known.set(s, (w = measure ? measure(s) : widthOf(s, font)));
    return w;
  };
  const shares = sharesOf(c, room);
  const line = t.fontSize * t.lineHeight;
  const was = t.y + t.height;
  const at = (w: number, h: number) => {
    const a = areaOf(shares, w, h);
    const lines = wrap(t.originalText, a.w, m);
    const th = lines.length * line;
    // Further texts below the label move with its bottom edge.
    const push = members.length ? c.y + topIn(a, th, t.verticalAlign) + th - was : 0;
    const moved = members.map((e) => ({ e, y: e.y + (e.y >= was - 1 ? push : 0) }));
    const holdsAll = moved.every(({ e, y }) => e.x + e.width <= c.x + w - PAD + 1 && y + e.height <= c.y + h - PAD + 1);
    return { w, h, lines, tw: Math.max(...lines.map(m)), th, moved, area: a, holdsAll };
  };
  if (!fit) return at(c.width, c.height);

  // A shape grows rather than break a word, up to a word as wide as a shape gets by itself.
  const word = Math.min(WRAP_AT, Math.max(0, ...t.originalText.split(/\s+/).map(m)));
  if (!fit.keep) {
    const natural = Math.max(0, ...t.originalText.split("\n").map(m));
    const widest = areaOf(shares, Math.max(fit.minW, fit.maxW), 0).w;
    const w = Math.max(fit.minW, Math.ceil((Math.max(word, Math.min(natural, widest)) + 2 * PAD) / shares[2] + 0.01));
    const { th } = at(w, fit.minH);
    return at(w, Math.max(fit.minH, Math.ceil((th + 2 * PAD) / shares[3])));
  }
  // The smallest scale that takes the text, in thousandths. Wrapping never gets longer with more width.
  const scaled = (k: number) => at((fit.minW * k) / 1000, (fit.minH * k) / 1000);
  const fits = (k: number) => {
    const s = scaled(k);
    return s.th <= s.area.h + 0.01 && word <= s.area.w + 0.01 && s.holdsAll;
  };
  const key = members.length ? "" : JSON.stringify([t.originalText, font, line, fit, shares]);
  const last = scales.get(c.id);
  if (key && last?.key === key) return scaled(last.k);
  let k = 1000;
  if (!fits(k)) {
    let low = k;
    k *= 2;
    while (!fits(k) && k < 256_000) [low, k] = [k, k * 2];
    while (k - low > 1) {
      const mid = (low + k) >> 1;
      if (fits(mid)) k = mid;
      else low = mid;
    }
  }
  if (key) scales.set(c.id, { key, k });
  return scaled(k);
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

  /** A shape Drawlith sizes itself, with its text and the rest of its parts. */
  const settle = (c: ExcalidrawElement) => {
    if (s.isResizing) {
      if (fitOf(c)) resized.add(c.id);
      return;
    }
    const t = byId.get(c.boundElements!.find((b) => b.type === "text")!.id) as ExcalidrawTextElement | undefined;
    if (!t || t.isDeleted) return;
    const parts = shapeParts(c, elements);
    let fit = fitOf(c) ?? firstFit(c, keepsProportions(c, parts));
    if (started.has(c.id)) {
      if (!t.originalText) return;
      started.delete(c.id);
      // It starts from the size it has now, which may have changed since a mode was chosen.
      if (fit) fit = { ...fit, minW: c.width, minH: c.height, maxW: Math.max(fit.maxW, c.width) };
    }
    if (resized.delete(c.id) && fit) fit = resizedFit(c);
    const stored = customOf(c)?.drawlithRoom;
    const found = roomFor(c, parts);
    // Only a real change (other sides, a flip) replaces it, not the last decimals.
    const room = stored && (!found || found.every((v, i) => Math.abs(v - stored[i]) < 0.005)) ? stored : found;

    // shortcut: a turned note doesn't make room for its further texts; level it to have them fitted.
    const members = c.angle ? [] : membersOf(c, elements);
    const { w, h, lines, tw, th, moved } = sizeFor(c, t, fit, room, members);
    // Containers grow down and to the right, so what is in them stays; other shapes grow around their middle.
    const still = isContainer(c) && !c.angle;
    const to = { x: still ? c.x : c.x + (c.width - w) / 2, y: still ? c.y : c.y + (c.height - h) / 2, width: w, height: h };
    const sized = !near(c.width, w) || !near(c.height, h);
    const next = sized ? { ...c, ...to } : c;
    if (sized) for (const p of parts) changed.push(scalePart(p, c, w / (c.width || 1), h / (c.height || 1)));
    if (sized || room !== stored || JSON.stringify(fit) !== JSON.stringify(fitOf(c)))
      changed.push(newElementWith(c, { ...(sized ? to : {}), customData: { ...c.customData, drawlithFit: fit, ...(room ? { drawlithRoom: room } : {}) } }));
    const text = lines.join("\n");
    const { x, y } = placeText(next, { width: tw, height: th, textAlign: t.textAlign, verticalAlign: t.verticalAlign }, room);
    if (t.text !== text || !near(t.x, x) || !near(t.y, y) || !near(t.width, tw) || !near(t.height, th)) changed.push(newElementWith(t, { text, x, y, width: tw, height: th }));
    for (const m of moved) if (!near(m.y, m.e.y)) changed.push(newElementWith(m.e, { y: m.y }));
    shadowTo(c, next);
  };

  for (const id of scope) {
    const c = byId.get(id);
    if (!c || c.isDeleted || !canFit(c)) continue;
    if (holds(c)) {
      settle(c);
      continue;
    }
    // Older shapes of other kinds stay with the engine. shortcut: so do rotated rectangles that
    // resize; fitting them this way would shift their centre.
    if (!isPlain(c) || c.angle) continue;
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
