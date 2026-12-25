import type { Run } from "./runs";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";

/**
 * What a shape, text or picture looks like beyond the engine's own settings: gradients, shadows,
 * more line styles, picture adjustments, picture shapes and text effects. All of it is kept in one
 * place, `customData.drawlithFx`; an older Drawlith simply shows the shape without it.
 *
 * This file is the pure part (values, geometry, colour maths). draw-effects.ts paints them.
 */
export interface Gradient {
  kind: "linear" | "radial";
  /** Degrees, 0 pointing right, 90 pointing down. */
  angle: number;
  /** Two or three colours, evenly spaced. The first is also the plain fill. */
  stops: string[];
}
export interface Shadow {
  x: number;
  y: number;
  blur: number;
  color: string;
  /** 0 to 100. */
  opacity: number;
}
export type LineStyle = "long" | "dashdot" | "double";
/** Each from -100 to 100, 0 leaving the picture as it is. `mono` is 0 to 100. */
export interface PictureLook {
  brightness?: number;
  contrast?: number;
  saturation?: number;
  warmth?: number;
  mono?: number;
}
export type PictureShape = "circle" | "pill" | "diamond" | "hexagon" | "star" | "heart" | "arch" | "blob";
export interface TextFx {
  outline?: { color: string; width: number };
  background?: string;
  /** Extra room between letters, in hundredths of the text size. */
  spacing?: number;
  /** Along an arc, from -100 to 100. Only for text that stands on its own. */
  curve?: number;
  /** Formatting of some of the words. */
  runs?: Run[];
}
/** Rounder than the engine allows on its own, up to a pill; or each corner by itself, clockwise from the top left. */
export type Corners = "full" | readonly [number, number, number, number];
export interface Fx {
  gradient?: Gradient;
  shadow?: Shadow;
  line?: LineStyle;
  picture?: PictureLook;
  shape?: PictureShape;
  text?: TextFx;
  corners?: Corners;
}

export const fxOf = (e: { customData?: Record<string, unknown> }) => (e.customData as { drawlithFx?: Fx } | undefined)?.drawlithFx;

/** The element's custom data with some effects changed; an effect set to undefined is taken away. */
export function withFx(e: ExcalidrawElement, change: Partial<Fx>) {
  const next: Record<string, unknown> = { ...fxOf(e), ...change };
  for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
  const custom: Record<string, unknown> = { ...e.customData, drawlithFx: next };
  if (!Object.keys(next).length) delete custom.drawlithFx;
  return custom;
}

/** Letter spacing in board units. */
export const spacingPx = (e: { fontSize: number; customData?: Record<string, unknown> }) => ((fxOf(e)?.text?.spacing ?? 0) * e.fontSize) / 100;
type TextLike = { fontSize: number; customData?: Record<string, unknown>; containerId?: string | null; autoResize?: boolean };
/** How far a text is bent: 0 inside a shape or in a column of set width. */
export const curveOf = (e: TextLike) => (e.containerId || e.autoResize === false ? 0 : (fxOf(e)?.text?.curve ?? 0));
/** Letter spacing and the bend travel in the font's own text, as comments, so that measuring and drawing agree. */
export function fontMark(e: TextLike) {
  const s = spacingPx(e);
  const c = e.customData ? curveOf(e) : 0;
  return `${s ? ` /*ls${Number(s.toFixed(2))}*/` : ""}${c ? ` /*cv${c}*/` : ""}`;
}

/** How far a shadow reaches past the shape, in board units. */
export const reach = (s: Shadow | undefined) => (s ? Math.ceil(Math.max(Math.abs(s.x), Math.abs(s.y)) + s.blur * 1.2) : 0);

/** The box a shape is drawn in, relative to its own position: a line's points can start anywhere. */
export function localBox(e: ExcalidrawElement) {
  if (!("points" in e) || !e.points.length) return { x: 0, y: 0, w: e.width, h: e.height };
  let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of e.points) {
    x1 = Math.min(x1, x);
    y1 = Math.min(y1, y);
    x2 = Math.max(x2, x);
    y2 = Math.max(y2, y);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** Where a gradient starts and ends, so its first and last colours just reach the box's corners. */
export function gradientLine(g: Gradient, box: { x: number; y: number; w: number; h: number }) {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  if (g.kind === "radial") return { cx, cy, r: Math.hypot(box.w, box.h) / 2 };
  const a = (g.angle * Math.PI) / 180;
  const half = (Math.abs(Math.cos(a)) * box.w + Math.abs(Math.sin(a)) * box.h) / 2;
  return { cx, cy, x1: cx - Math.cos(a) * half, y1: cy - Math.sin(a) * half, x2: cx + Math.cos(a) * half, y2: cy + Math.sin(a) * half };
}

/** "#rrggbb" with an opacity from 0 to 100. */
export function rgba(color: string, opacity: number) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(color);
  return m ? `rgba(${m.slice(1).map((h) => parseInt(h, 16)).join(", ")}, ${opacity / 100})` : color;
}

/** Dashes for a line of width `w`, on top of the engine's solid, dashed and dotted. */
export function dashes(style: LineStyle | undefined, w: number): number[] | undefined {
  if (style === "long") return [10 + w * 6, 6 + w * 2];
  if (style === "dashdot") return [6 + w * 4, 4 + w * 2, 0.01, 4 + w * 2];
}

type Matrix = number[]; // 4 rows of 5: red, green, blue, alpha from [r, g, b, a, 1], values 0 to 1
const times = (a: Matrix, b: Matrix): Matrix =>
  Array.from({ length: 20 }, (_, i) => {
    const row = Math.floor(i / 5) * 5;
    const col = i % 5;
    let v = col === 4 ? a[row + 4] : 0;
    for (let k = 0; k < 4; k++) v += a[row + k] * b[k * 5 + col];
    return v;
  });
const LUM = [0.2126, 0.7152, 0.0722];
function saturate(s: number): Matrix {
  const row = (i: number) => LUM.map((l, j) => l * (1 - s) + (i === j ? s : 0));
  return [...row(0), 0, 0, ...row(1), 0, 0, ...row(2), 0, 0, 0, 0, 0, 1, 0];
}

/** All of a picture's adjustments as one colour matrix, the same on screen, in PNG and in SVG. */
export function pictureMatrix(p: PictureLook): Matrix | null {
  const { brightness = 0, contrast = 0, saturation = 0, warmth = 0, mono = 0 } = p;
  if (!brightness && !contrast && !saturation && !warmth && !mono) return null;
  const c = contrast < 0 ? 1 + contrast / 125 : 1 + contrast / 66;
  const b = brightness / 200;
  const w = warmth / 100;
  const tone: Matrix = [c, 0, 0, 0, (1 - c) / 2 + b, 0, c, 0, 0, (1 - c) / 2 + b, 0, 0, c, 0, (1 - c) / 2 + b, 0, 0, 0, 1, 0];
  const temper: Matrix = [1 + 0.18 * w, 0, 0, 0, 0, 0, 1 + 0.03 * w, 0, 0, 0, 0, 0, 1 - 0.2 * w, 0, 0, 0, 0, 0, 1, 0];
  const s = (saturation < 0 ? 1 + saturation / 100 : 1 + saturation / 60) * (1 - mono / 100);
  return times(tone, times(temper, saturate(s)));
}

/** Ready-made looks for a picture. */
export const PICTURE_LOOKS: [string, PictureLook][] = [
  ["Original", {}],
  ["Vivid", { contrast: 14, saturation: 34 }],
  ["Warm", { warmth: 55, saturation: 8, brightness: 4 }],
  ["Cool", { warmth: -55, contrast: 6 }],
  ["Faded", { contrast: -28, brightness: 12, saturation: -28 }],
  ["Mono", { mono: 100, contrast: 10 }],
  ["Noir", { mono: 100, contrast: 46, brightness: -10 }],
  ["Sepia", { mono: 78, warmth: 100, contrast: -4 }],
];

/** The outline of a picture shape in a w × h box, as SVG path data. */
export function shapePath(shape: PictureShape, w: number, h: number): string {
  const p = (x: number, y: number) => `${round(x * w)} ${round(y * h)}`;
  const poly = (pts: [number, number][]) => `M${pts.map(([x, y]) => p(x, y)).join("L")}Z`;
  switch (shape) {
    case "circle":
      return ellipse(w / 2, h / 2, w / 2, h / 2);
    case "pill":
      return roundedRect(w, h, Math.min(w, h) / 2);
    case "diamond":
      return poly([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]);
    case "hexagon":
      return poly([[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]]);
    case "star":
      return poly(
        Array.from({ length: 10 }, (_, i): [number, number] => {
          const r = i % 2 ? 0.225 : 0.5;
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          // The five points of a star fill its box.
          return [0.5 + (r * Math.cos(a)) / 0.951, (0.5 + r * Math.sin(a)) / 0.905];
        }),
      );
    case "heart":
      return `M${p(0.5, 1)}C${p(0.36, 0.87)} ${p(0, 0.62)} ${p(0, 0.3)}C${p(0, 0.1)} ${p(0.14, 0)} ${p(0.27, 0)}C${p(0.38, 0)} ${p(0.46, 0.06)} ${p(0.5, 0.16)}C${p(0.54, 0.06)} ${p(0.62, 0)} ${p(0.73, 0)}C${p(0.86, 0)} ${p(1, 0.1)} ${p(1, 0.3)}C${p(1, 0.62)} ${p(0.64, 0.87)} ${p(0.5, 1)}Z`;
    case "arch": {
      const r = Math.min(w / 2, h);
      return `M0 ${round(h)}V${round(r)}A${round(w / 2)} ${round(r)} 0 0 1 ${round(w)} ${round(r)}V${round(h)}Z`;
    }
    case "blob":
      return `M${p(0.42, 0.04)}C${p(0.68, -0.08)} ${p(1.06, 0.1)} ${p(0.99, 0.42)}C${p(0.95, 0.6)} ${p(0.82, 0.62)} ${p(0.8, 0.78)}C${p(0.77, 0.98)} ${p(0.5, 1.06)} ${p(0.28, 0.95)}C${p(0.02, 0.82)} ${p(-0.06, 0.56)} ${p(0.06, 0.36)}C${p(0.14, 0.22)} ${p(0.24, 0.12)} ${p(0.42, 0.04)}Z`;
  }
}
const round = (n: number) => Math.round(n * 100) / 100;
const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  `M${round(cx - rx)} ${round(cy)}A${round(rx)} ${round(ry)} 0 1 1 ${round(cx + rx)} ${round(cy)}A${round(rx)} ${round(ry)} 0 1 1 ${round(cx - rx)} ${round(cy)}Z`;
export function roundedRect(w: number, h: number, r: number | readonly [number, number, number, number]) {
  const [a, b, c, d] = (typeof r === "number" ? [r, r, r, r] : r).map((v) => Math.min(v, w / 2, h / 2));
  const arc = (v: number, x: number, y: number) => (v ? `A${round(v)} ${round(v)} 0 0 1 ${round(x)} ${round(y)}` : "");
  return `M${round(a)} 0H${round(w - b)}${arc(b, w, b)}V${round(h - c)}${arc(c, w - c, h)}H${round(d)}${arc(d, 0, h - d)}V${round(a)}${arc(a, a, 0)}Z`;
}

/** A frame's own background. All of them lie beneath every drawing. */
export const frameFillOf = (e: { customData?: Record<string, unknown> }) => (e.customData as { drawlithFrameFill?: string } | undefined)?.drawlithFrameFill;
