import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { curveOf, dashes, fontMark, frameFillOf, fxOf, gradientLine, localBox, pictureMatrix, reach, rgba, roundedRect, shapePath, type Fx } from "./effects";
import { fontOf, holds, newLabel, placeText, textRoom, widthOf, wrap } from "./autosize";
import { inkKey } from "./dark-canvas";
import { isFrame } from "./frames";
import { bindsText, newTextIn } from "./free-text";
import { arc } from "./curve";
import { cornersOf, radiusOf } from "./finish";
import { snapLine, snapTurn } from "./line-snap";
import { registerTypefaces } from "./typefaces";
import { BARS, lineStarts, pieces, type Mark, type Run } from "./runs";
import { styleEditor } from "./text-format";

/**
 * Paints the effects in effects.ts. The engine calls in here at a few points of its drawing (see
 * scripts/patch-excalidraw.mjs): once for each element with something of its own to draw, on screen
 * and in PNG and PDF exports; once for each element of an SVG; and once before everything, for the
 * backgrounds of frames. An element without effects costs one property lookup.
 */
type Ctx = CanvasRenderingContext2D & { drawlith?: unknown };
type Drawable = { sets: { type: "path" | "fillPath" | "fillSketch"; ops: unknown[] }[]; options: { fill?: unknown; strokeLineDash?: number[]; strokeWidth: number; [k: string]: unknown } };
type Rough = { draw(d: Drawable): void; constructor: new (canvas: HTMLCanvasElement) => Rough };
type DrawFn = (e: ExcalidrawElement, rc: Rough, ctx: Ctx, cfg: unknown, app: unknown) => void;
type Shapes = { get(e: ExcalidrawElement): Drawable | Drawable[] | null | undefined };

/** The element being drawn by the engine on our behalf, so it isn't handed back to us. */
let inner: ExcalidrawElement | null = null;

const SHAPES = new Set(["rectangle", "diamond", "ellipse", "line", "arrow"]);

function draw(e: ExcalidrawElement, rc: Rough, ctx: Ctx, cfg: unknown, app: unknown, engine: DrawFn, shapes: Shapes): boolean {
  const fx = e === inner ? undefined : fxOf(e);
  if (!fx) return false;
  const plain = (c: Ctx, r: Rough) => {
    inner = e;
    try {
      engine(e, r, c, cfg, app);
    } finally {
      inner = null;
    }
  };
  const paint = (c: Ctx, r: Rough) => {
    if (SHAPES.has(e.type)) paintShape(e, fx, c, r, shapes, plain);
    else if (e.type === "image") paintPicture(e, fx, c, r, plain);
    else if (e.type === "text") paintText(e, fx, c, () => plain(c, r));
    else plain(c, r);
  };
  if (!fx.shadow) {
    paint(ctx, rc);
    return true;
  }
  // The shadow of the whole, not of its fill and its outline apart: draw it aside, then once with a shadow.
  const { x, y, blur, color, opacity } = fx.shadow;
  const t = ctx.getTransform();
  const scale = Math.hypot(t.a, t.b);
  const drawn = aside(e, ctx, rc, paint, (layer, left, top) => {
    ctx.shadowColor = rgba(color, opacity);
    ctx.shadowBlur = blur * scale;
    ctx.shadowOffsetX = t.a * x + t.c * y;
    ctx.shadowOffsetY = t.b * x + t.d * y;
    ctx.drawImage(layer, left, top);
  });
  if (!drawn) paint(ctx, rc);
  return true;
}

/**
 * Draws on a canvas of its own, just big enough for the element, then hands that back to be placed. False
 * when the browser has no memory left for another canvas: the caller then draws without the effect.
 */
function aside(e: ExcalidrawElement, ctx: Ctx, rc: Rough, paint: (c: Ctx, r: Rough) => void, place: (layer: HTMLCanvasElement, left: number, top: number) => void) {
  const t = ctx.getTransform();
  const box = localBox(e);
  const m = 12 + e.strokeWidth * 6 + ("fontSize" in e ? (e as ExcalidrawTextElement).fontSize : 0);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const px of [box.x - m, box.x + box.w + m])
    for (const py of [box.y - m, box.y + box.h + m]) {
      xs.push(t.a * px + t.c * py + t.e);
      ys.push(t.b * px + t.d * py + t.f);
    }
  const left = Math.max(0, Math.floor(Math.min(...xs)));
  const top = Math.max(0, Math.floor(Math.min(...ys)));
  const width = Math.min(ctx.canvas.width, Math.ceil(Math.max(...xs))) - left;
  const height = Math.min(ctx.canvas.height, Math.ceil(Math.max(...ys))) - top;
  if (width <= 0 || height <= 0) return true;
  const layer = document.createElement("canvas");
  layer.width = width;
  layer.height = height;
  const c = layer.getContext("2d") as Ctx | null;
  if (!c) return false;
  c.drawlith = ctx.drawlith;
  c.setTransform(t.a, t.b, t.c, t.d, t.e - left, t.f - top);
  paint(c, new rc.constructor(layer));
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  place(layer, left, top);
  ctx.restore();
  // Freed now, not whenever the browser collects it: a drag makes one of these a frame.
  layer.width = layer.height = 0;
  return true;
}

function gradientOn(ctx: Ctx, e: ExcalidrawElement, g: NonNullable<Fx["gradient"]>) {
  const l = gradientLine(g, localBox(e));
  const paint = "r" in l ? ctx.createRadialGradient(l.cx, l.cy, 0, l.cx, l.cy, l.r!) : ctx.createLinearGradient(l.x1, l.y1, l.x2, l.y2);
  g.stops.forEach((c, i) => paint.addColorStop(i / (g.stops.length - 1), c));
  return paint;
}
const hasGradient = (e: ExcalidrawElement, fx: Fx) => (fx.gradient && e.backgroundColor !== "transparent" && e.fillStyle === "solid" ? fx.gradient : undefined);

function paintShape(e: ExcalidrawElement, fx: Fx, ctx: Ctx, rc: Rough, shapes: Shapes, plain: (c: Ctx, r: Rough) => void) {
  const made = shapes.get(e);
  const g = hasGradient(e, fx);
  if (!made || (!g && !fx.line)) return plain(ctx, rc);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const list = Array.isArray(made) ? made : [made];
  const dash = dashes(fx.line, e.strokeWidth);
  list.forEach((d, i) => {
    // An arrow's heads come after its line and keep their own look.
    if (i > 0) return rc.draw(d);
    const options = { ...d.options, ...(g ? { fill: gradientOn(ctx, e, g) } : {}), ...(dash ? { strokeLineDash: dash } : {}) };
    if (fx.line !== "double") return rc.draw({ ...d, options });
    rc.draw({ ...d, sets: d.sets.filter((s) => s.type !== "path"), options });
    const line = d.sets.filter((s) => s.type === "path");
    const drawn = aside(
      e,
      ctx,
      rc,
      (c, r) => {
        c.lineJoin = "round";
        c.lineCap = "butt";
        r.draw({ ...d, sets: line, options: { ...options, strokeWidth: e.strokeWidth * 3 } });
        c.globalCompositeOperation = "destination-out";
        r.draw({ ...d, sets: line, options: { ...options, strokeWidth: e.strokeWidth, stroke: "#000000" } });
      },
      (layer, left, top) => ctx.drawImage(layer, left, top),
    );
    if (!drawn) rc.draw({ ...d, sets: line, options });
  });
}

function paintPicture(e: ExcalidrawElement, fx: Fx, ctx: Ctx, rc: Rough, plain: (c: Ctx, r: Rough) => void) {
  const matrix = fx.picture && pictureMatrix(fx.picture);
  const cut = (c: Ctx, r: Rough) => {
    c.save();
    if (fx.shape) c.clip(new Path2D(shapePath(fx.shape, e.width, e.height)));
    plain(c, r);
    c.restore();
  };
  if (!matrix) return cut(ctx, rc);
  const drawn = aside(e, ctx, rc, cut, (layer, left, top) => {
    recolour(layer, matrix);
    ctx.drawImage(layer, left, top);
  });
  if (!drawn) cut(ctx, rc);
}

/** Applies a colour matrix to every pixel. Not the canvas's own filter: Safari doesn't have it. */
function recolour(canvas: HTMLCanvasElement, m: number[]) {
  const c = canvas.getContext("2d")!;
  let image: ImageData;
  try {
    image = c.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    return; // A picture the browser won't let us read stays as it is.
  }
  const d = image.data;
  const [r5, g5, b5] = [m[4] * 255, m[9] * 255, m[14] * 255];
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    d[i] = m[0] * r + m[1] * g + m[2] * b + r5;
    d[i + 1] = m[5] * r + m[6] * g + m[7] * b + g5;
    d[i + 2] = m[10] * r + m[11] * g + m[12] * b + b5;
  }
  c.putImageData(image, 0, 0);
}

/** Bold is the same letters with a little more ink; italic is the same letters leaning. */
const BOLD = 0.045;
const SLANT = 0.22;
/** Some letters with one look, from `x` along the baseline `y`. */
function ink(ctx: Ctx, write: Ctx["fillText"], size: number, words: string, x: number, y: number, w: number, mark: Mark) {
  const bar = ([top, height]: readonly [number, number]) => ctx.fillRect(x, y + size * top, w, size * height);
  ctx.save();
  if (mark.h) {
    ctx.fillStyle = mark.h;
    bar(BARS.h);
    // Plain ink stays dark on a light band, also in dark mode.
    ctx.fillStyle = "#1b1d24";
  }
  if (mark.c) ctx.fillStyle = mark.c;
  if (mark.u) bar(BARS.u);
  if (mark.i) ctx.transform(1, 0, -SLANT, 1, SLANT * y, 0);
  if (mark.b) {
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = size * BOLD;
    ctx.lineJoin = "round";
    ctx.strokeText(words, x, y);
  }
  write.call(ctx, words, x, y);
  if (mark.s) bar(BARS.s);
  ctx.restore();
}

/** The letters of a text along an arc, each with its place and its look. */
function bent(e: ExcalidrawTextElement) {
  const lines = e.text.split("\n");
  const font = fontOf(e);
  const bow = arc(lines.map((l) => widthOf(l, font)), e.fontSize, e.fontSize * e.lineHeight, curveOf(e));
  const runs = fxOf(e)?.text?.runs ?? [];
  const starts = runs.length ? lineStarts(e.originalText, e.text) : null;
  return lines.flatMap((l, row) =>
    [...new Intl.Segmenter().segment(l)].map(({ segment, index }) => {
      const w = widthOf(segment, font);
      const mark: Mark = starts ? pieces(runs, starts[row] + index, starts[row] + index + 1)[0].mark : {};
      return { letter: segment, w, mark, ...bow.at(row, widthOf(l.slice(0, index), font) + w / 2) };
    }),
  );
}

function paintBent(e: ExcalidrawTextElement, fx: Fx, ctx: Ctx) {
  const outline = fx.text?.outline;
  const letters = bent(e);
  const each = (paint: (l: (typeof letters)[number]) => void) => {
    for (const l of letters) {
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.turn);
      paint(l);
      ctx.restore();
    }
  };
  ctx.save();
  ctx.font = fontOf(e);
  ctx.textAlign = "left";
  ctx.fillStyle = e.strokeColor;
  // Every outline first, or a letter's would cover the one before.
  if (outline) {
    ctx.lineJoin = "round";
    ctx.strokeStyle = outline.color;
    ctx.lineWidth = outline.width * 2;
    each((l) => ctx.strokeText(l.letter, -l.w / 2, 0));
  }
  each((l) => ink(ctx, ctx.fillText, e.fontSize, l.letter, -l.w / 2, 0, l.w, l.mark));
  ctx.restore();
}

function paintText(e: ExcalidrawTextElement, fx: Fx, ctx: Ctx, plain: () => void) {
  if (curveOf(e)) return paintBent(e, fx, ctx);
  const { outline, background, runs } = fx.text ?? {};
  if (!outline && !background && !runs?.length) return plain();
  const starts = runs?.length ? lineStarts(e.originalText, e.text) : null;
  let row = 0;
  // The engine lays the lines out; we paint behind each one it writes.
  const write = ctx.fillText;
  const line = e.fontSize * e.lineHeight;
  if (background) {
    const boxes: [number, number, number][] = [];
    ctx.fillText = (t: string, x: number, y: number) => {
      if (t.trim()) {
        const w = ctx.measureText(t).width;
        boxes.push([ctx.textAlign === "center" ? x - w / 2 : ctx.textAlign === "right" || ctx.textAlign === "end" ? x - w : x, y, w]);
      }
    };
    plain();
    ctx.save();
    ctx.fillStyle = background;
    for (const [x, y, w] of boxes) {
      const pad = e.fontSize * 0.22;
      ctx.beginPath();
      ctx.roundRect(x - pad, y - e.fontSize * 0.92 - (line - e.fontSize * 1.25) / 2, w + pad * 2, Math.max(line, e.fontSize * 1.2), e.fontSize * 0.16);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.fillText = function (this: Ctx, t: string, x: number, y: number) {
    if (outline) {
      this.save();
      this.lineJoin = "round";
      this.strokeStyle = outline.color;
      this.lineWidth = outline.width * 2;
      this.strokeText(t, x, y);
      this.restore();
    }
    const from = starts?.[row++];
    if (from === undefined) return write.call(this, t, x, y);
    const left = this.textAlign === "center" ? x - this.measureText(t).width / 2 : this.textAlign === "right" || this.textAlign === "end" ? x - this.measureText(t).width : x;
    this.save();
    this.textAlign = "left";
    for (const { from: a, to: b, mark } of pieces(runs!, from, from + t.length)) {
      const words = t.slice(a - from, b - from);
      const at = left + this.measureText(t.slice(0, a - from)).width;
      const w = this.measureText(words).width;
      ink(this, write, e.fontSize, words, at, y, w, mark);
    }
    this.restore();
  };
  try {
    plain();
  } finally {
    ctx.fillText = write;
  }
}

/** The backgrounds of frames, beneath everything, lower frames first. */
function under(ctx: Ctx, elements: readonly ExcalidrawElement[], app: { scrollX: number; scrollY: number; zoom: { value: number }; frameRendering: { outline: boolean } }) {
  for (const f of elements) {
    const fill = isFrame(f) && frameFillOf(f);
    if (!fill) continue;
    ctx.save();
    ctx.globalAlpha = f.opacity / 100;
    ctx.beginPath();
    // Rounded like the frame's outline; a frame exported on its own fills its page.
    ctx.roundRect(f.x + app.scrollX, f.y + app.scrollY, f.width, f.height, app.frameRendering.outline ? 8 / app.zoom.value : 0);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// SVG

const NS = "http://www.w3.org/2000/svg";
function node(name: string, attributes: Record<string, string | number>, ...children: Node[]) {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attributes)) n.setAttribute(k, String(v));
  n.append(...children);
  return n;
}

function underSvg(root: SVGSVGElement, elements: readonly ExcalidrawElement[], cfg: { offsetX: number; offsetY: number; frameRendering: { outline: boolean } }) {
  for (const f of elements) {
    const fill = isFrame(f) && frameFillOf(f);
    if (fill) root.append(node("rect", { x: f.x + cfg.offsetX, y: f.y + cfg.offsetY, width: f.width, height: f.height, rx: cfg.frameRendering.outline ? 8 : 0, fill, "fill-opacity": f.opacity / 100 }));
  }
}

/** Adds an element's effects to the nodes the engine just wrote for it (those after the first `from`). */
function svg(e: ExcalidrawElement, root: SVGSVGElement, from: number, x: number, y: number) {
  const fx = fxOf(e);
  const shaped = e.type === "image" && e.roundness;
  if (!fx && !shaped) return;
  const made = [...root.childNodes].slice(from).filter((n): n is SVGGraphicsElement => n instanceof SVGElement);
  if (!made.length) return;
  const id = (what: string) => `${what}-${e.id}`;
  const defs = node("defs", {});
  const all = <T extends Element>(q: string) => made.flatMap((n) => [...(n.matches(q) ? [n as unknown as T] : []), ...n.querySelectorAll<T>(q)]);
  const g = fx && hasGradient(e, fx);
  if (g) {
    const l = gradientLine(g, localBox(e));
    const stops = g.stops.map((c, i) => node("stop", { offset: i / (g.stops.length - 1), "stop-color": c }));
    defs.append(
      "r" in l
        ? node("radialGradient", { id: id("fill"), gradientUnits: "userSpaceOnUse", cx: l.cx, cy: l.cy, r: l.r! }, ...stops)
        : node("linearGradient", { id: id("fill"), gradientUnits: "userSpaceOnUse", x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2 }, ...stops),
    );
    for (const p of all("path")) if (p.getAttribute("fill")?.toLowerCase() === e.backgroundColor.toLowerCase() && p.getAttribute("stroke") === "none") p.setAttribute("fill", `url(#${id("fill")})`);
  }
  if (fx?.line && SHAPES.has(e.type)) {
    const first = all("path").find((p) => p.getAttribute("fill") === "none");
    const dash = dashes(fx.line, e.strokeWidth);
    if (first && dash) first.setAttribute("stroke-dasharray", dash.join(" "));
    if (first && fx.line === "double") {
      const d = first.getAttribute("d")!;
      const b = localBox(e);
      const m = e.strokeWidth * 3 + 4;
      const edge = { d, fill: "none", "stroke-linecap": "butt" };
      defs.append(
        node(
          "mask",
          { id: id("double"), maskUnits: "userSpaceOnUse", x: b.x - m, y: b.y - m, width: b.w + 2 * m, height: b.h + 2 * m },
          node("path", { ...edge, stroke: "#fff", "stroke-width": e.strokeWidth * 3 + 2 }),
          node("path", { ...edge, stroke: "#000", "stroke-width": e.strokeWidth }),
        ),
      );
      first.setAttribute("stroke-width", String(e.strokeWidth * 3));
      first.setAttribute("stroke-linecap", "butt");
      first.setAttribute("mask", `url(#${id("double")})`);
    }
  }
  if (e.type === "text" && fx?.text && curveOf(e)) bendSvg(e, all<SVGTextElement>("text"));
  else if (e.type === "text" && fx?.text) {
    const { outline, background, spacing, runs } = fx.text;
    const starts = runs?.length ? lineStarts(e.originalText, e.text) : null;
    for (const [row, t] of all<SVGTextElement>("text").entries()) {
      if (starts) formatLine(e, t, runs!, starts[row]);
      if (spacing) t.setAttribute("letter-spacing", String((spacing * e.fontSize) / 100));
      if (outline) for (const [k, v] of Object.entries({ stroke: outline.color, "stroke-width": outline.width * 2, "stroke-linejoin": "round", "paint-order": "stroke" })) t.setAttribute(k, String(v));
      if (!background || !t.textContent?.trim()) continue;
      const w = textWidth(e, t.textContent);
      const at = Number(t.getAttribute("x"));
      const left = e.textAlign === "center" ? at - w / 2 : e.textAlign === "right" ? at - w : at;
      const pad = e.fontSize * 0.22;
      const line = e.fontSize * e.lineHeight;
      // Behind every line, or a line's box would cover the end of the one above.
      t.parentNode!.prepend(node("rect", { x: left - pad, y: Number(t.getAttribute("y")) - e.fontSize * 0.92 - (line - e.fontSize * 1.25) / 2, width: w + pad * 2, height: Math.max(line, e.fontSize * 1.2), rx: e.fontSize * 0.16, fill: background }));
    }
  }
  // What the whole element goes through, outside in: its shadow, then its shape, then its colours.
  let whole: SVGElement[] = made;
  const wrap = (attributes: Record<string, string>) => {
    const outer = node("g", attributes);
    whole[0].before(outer);
    outer.append(...whole);
    whole = [outer];
  };
  const matrix = fx?.picture && pictureMatrix(fx.picture);
  if (matrix) {
    defs.append(node("filter", { id: id("look"), x: 0, y: 0, width: 1, height: 1, "color-interpolation-filters": "sRGB" }, node("feColorMatrix", { type: "matrix", values: matrix.map((v) => Number(v.toFixed(4))).join(" ") })));
    wrap({ filter: `url(#${id("look")})` });
  }
  const turn = `translate(${x} ${y}) rotate(${(e.angle * 180) / Math.PI} ${e.width / 2} ${e.height / 2})`;
  if (e.type === "image" && (fx?.shape || shaped)) {
    const flip = e.scale[0] !== 1 || e.scale[1] !== 1 ? ` translate(${e.width / 2} ${e.height / 2}) scale(${e.scale.join(" ")}) translate(${-e.width / 2} ${-e.height / 2})` : "";
    const d = fx?.shape ? shapePath(fx.shape, e.width, e.height) : roundedRect(e.width, e.height, radiusOf(e));
    defs.append(node("clipPath", { id: id("shape") }, node("path", { d, transform: turn + flip })));
    wrap({ "clip-path": `url(#${id("shape")})` });
  }
  if (fx?.shadow) {
    const s = fx.shadow;
    const a = e.angle;
    defs.append(
      node(
        "filter",
        { id: id("shadow"), filterUnits: "userSpaceOnUse", ...around(e, x, y, reach(s)), "color-interpolation-filters": "sRGB" },
        // The shadow turns with the shape, as on the board.
        node("feDropShadow", { dx: s.x * Math.cos(a) - s.y * Math.sin(a), dy: s.x * Math.sin(a) + s.y * Math.cos(a), stdDeviation: s.blur / 2, "flood-color": s.color, "flood-opacity": s.opacity / 100 }),
      ),
    );
    wrap({ filter: `url(#${id("shadow")})` });
  }
  if (defs.childNodes.length) root.append(defs);
}

const lookSvg = (e: ExcalidrawTextElement, mark: Mark) => {
  const color = mark.c ?? e.strokeColor;
  return {
    fill: color,
    ...(mark.i ? { "font-style": "italic" } : {}),
    ...(mark.b && !fxOf(e)?.text?.outline ? { stroke: color, "stroke-width": e.fontSize * BOLD, "stroke-linejoin": "round" } : {}),
    ...(mark.u || mark.s ? { "text-decoration": `${mark.u ? "underline " : ""}${mark.s ? "line-through" : ""}`.trim() } : {}),
  };
};

/** A bent text in SVG: a text for every letter, in place of one for every line. */
function bendSvg(e: ExcalidrawTextElement, lines: SVGTextElement[]) {
  const [first] = lines;
  if (!first) return;
  const outline = fxOf(e)?.text?.outline;
  const letters = bent(e).map((l) => {
    const place = `translate(${l.x} ${l.y}) rotate(${(l.turn * 180) / Math.PI})`;
    const t = first.cloneNode() as SVGTextElement;
    const own = { x: -l.w / 2, y: 0, "text-anchor": "start", transform: place, ...lookSvg(e, l.mark), ...(outline ? { stroke: outline.color, "stroke-width": outline.width * 2, "stroke-linejoin": "round", "paint-order": "stroke" } : {}) };
    for (const [k, v] of Object.entries(own)) t.setAttribute(k, String(v));
    t.textContent = l.letter;
    if (l.mark.h) first.before(node("rect", { x: -l.w / 2, y: -e.fontSize * 0.95, width: l.w, height: e.fontSize * 1.2, fill: l.mark.h, transform: place }));
    return t;
  });
  first.before(...letters);
  lines.forEach((t) => t.remove());
}

/** Splits a line of an SVG text where its formatting changes. */
function formatLine(e: ExcalidrawTextElement, t: SVGTextElement, runs: Run[], from: number) {
  const line = t.textContent ?? "";
  const w = textWidth(e, line);
  const at = Number(t.getAttribute("x"));
  const left = e.textAlign === "center" ? at - w / 2 : e.textAlign === "right" ? at - w : at;
  t.replaceChildren(
    ...pieces(runs, from, from + line.length).map(({ from: a, to: b, mark }) => {
      const words = line.slice(a - from, b - from);
      const span = node("tspan", lookSvg(e, mark));
      span.textContent = words;
      if (mark.h) t.parentNode!.prepend(node("rect", { x: left + textWidth(e, line.slice(0, a - from)), y: Number(t.getAttribute("y")) - e.fontSize * 0.95, width: textWidth(e, words), height: e.fontSize * 1.2, fill: mark.h }));
      return span;
    }),
  );
}

/** A box around the element at any angle, with room for its shadow. */
function around(e: ExcalidrawElement, x: number, y: number, room: number) {
  const b = localBox(e);
  const r = Math.hypot(b.w, b.h) / 2 + room + e.strokeWidth * 3 + 20;
  const cx = x + b.x + b.w / 2;
  const cy = y + b.y + b.h / 2;
  return { x: cx - r, y: cy - r, width: 2 * r, height: 2 * r };
}

const textWidth = (e: ExcalidrawTextElement, text: string) => widthOf(text, fontOf(e));

/** The comments effects.ts puts in a font, for letter spacing and for the bend. */
const SPACING = /\/\*ls([\d.-]+)\*\//;
const BEND = /\/\*cv(-?[\d.]+)\*\//;
const COMMENTS = /\/\*.*?\*\//g;

let probe: CanvasRenderingContext2D | null = null;
/**
 * How far from its line an element's ink reaches, so a click anywhere on the ink picks it. A freehand
 * stroke varies in width: there it is the outline the engine drew that decides, all of it or none.
 */
function inkReach(e: ExcalidrawElement, x: number, y: number, drawn: Path2D | undefined) {
  if (e.type !== "freedraw") return (e.strokeWidth / 2) * (fxOf(e)?.line === "double" ? 3 : 1);
  if (!drawn) return 0;
  const box = localBox(e);
  const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
  const [dx, dy] = [x - e.x - cx, y - e.y - cy];
  const [cos, sin] = [Math.cos(-e.angle), Math.sin(-e.angle)];
  probe ??= document.createElement("canvas").getContext("2d");
  return probe?.isPointInPath(drawn, cx + dx * cos - dy * sin, cy + dx * sin + dy * cos) ? Infinity : 0;
}

let installed = false;
export function installEffects() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  registerTypefaces();
  const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, "font")!;
  Object.defineProperty(CanvasRenderingContext2D.prototype, "font", {
    ...d,
    set(this: CanvasRenderingContext2D, value: string) {
      const s = typeof value === "string" && value.includes("/*ls") ? SPACING.exec(value)?.[1] : undefined;
      d.set!.call(this, typeof value === "string" && value.includes("/*") ? value.replace(COMMENTS, "") : value);
      const next = s === undefined ? "0px" : `${s}px`;
      if ("letterSpacing" in this && this.letterSpacing !== next) this.letterSpacing = next;
    },
  });
  (globalThis as { drawlithDraw?: unknown }).drawlithDraw = {
    draw,
    svg,
    under,
    underSvg,
    font: fontMark,
    /** The box of a bent text; nothing for any other, which the engine measures itself. */
    measure(text: string, font: string, lineHeight: number) {
      const bend = font.includes("/*cv") && Number(BEND.exec(font)?.[1]);
      if (!bend) return undefined;
      const size = parseFloat(font);
      const { w, h } = arc(text.split("\n").map((l) => widthOf(l, font)), size, size * lineHeight, bend);
      return { width: w, height: h };
    },
    /** Every text on the board is broken into lines by the same rules. */
    wrap: (text: string, font: string, width: number) => wrap(text, width, (s) => widthOf(s, font)).join("\n"),
    /** A corner's radius for a side this long, where it isn't the engine's own rule. */
    radius(side: number, e: ExcalidrawElement) {
      const own = e.customData && cornersOf(e);
      return own ? Math.min(own === "full" ? ((e.roundness as { value?: number }).value ?? 32) : Math.min(...own), side / 2) : undefined;
    },
    /** The outline of a rectangle with corners of its own. */
    corners(e: ExcalidrawElement) {
      const own = e.customData && cornersOf(e);
      return own ? roundedRect(e.width, e.height, own === "full" ? radiusOf(e) : own) : undefined;
    },
    /** The open text editor looks like the text it writes. */
    editor: styleEditor,
    // Text in a shape whose size Drawlith looks after (see autosize.ts): where it goes, and no growing by the engine.
    holds,
    newLabel,
    textRoom: (e: ExcalidrawElement) => (holds(e) ? textRoom(e) : undefined),
    placeText: (e: ExcalidrawElement, t: ExcalidrawTextElement) => (holds(e) ? placeText(e, t) : undefined),
    /** Room for the shadow on the element's cached image, in screen pixels. */
    pad: (e: ExcalidrawElement) => (e.customData ? reach(fxOf(e)?.shadow) * window.devicePixelRatio : 0),
    /** Room for shadows around an export. */
    room: (els: readonly ExcalidrawElement[]) => els.reduce((m, e) => Math.max(m, e.customData ? reach(fxOf(e)?.shadow) : 0), 0),
    /** What a drawing depends on around it: a new background, of its frame or under it, can change its ink. */
    frameKey: (f: ExcalidrawElement | undefined, e: ExcalidrawElement, map: ReadonlyMap<string, ExcalidrawElement>) => `${f?.opacity ?? 100}${(f && frameFillOf(f)) ?? ""}${inkKey(e, map)}`,
    // Text written in a shape is a text of its own (see free-text.ts).
    bindsText,
    newTextIn,
    // What a click touches, and where the end of a line goes (see line-snap.ts).
    ink: inkReach,
    snapLine,
    snapTurn,
  };
}
