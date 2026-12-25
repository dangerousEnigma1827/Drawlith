import { convertToExcalidrawElements, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawLinearElement } from "@excalidraw/excalidraw/element/types";
import type { AppState } from "@excalidraw/excalidraw/types";

/**
 * The shape library. Shapes the engine draws itself (rectangle, ellipse, diamond) stay native.
 * Every other shape is a group of two engine elements: an outline (a closed line, which the engine
 * fills, sketches, resizes, rotates and exports like any line) and an invisible box over the same
 * area that holds the shape's text and takes arrow connections. A few add decoration (the top of a
 * cylinder, the bars of a predefined process). Nothing here is drawn by Drawlith itself, so every
 * engine feature keeps working.
 */

type Pt = [number, number];
/** An outline in pixels for a w × h shape; `closed` paths are filled. */
type Path = { points: Pt[]; closed: boolean; smooth?: boolean };
type Geometry = {
  outline: Path;
  /** Decoration drawn with the outline's stroke. */
  extras?: Path[];
  extraEllipses?: [number, number, number, number][];
  /**
   * The hidden box, as fractions of the shape: it holds the text and takes arrows, so it covers the
   * whole shape except a bubble's tail or a document's wavy edge. Default: all of it.
   */
  text?: [number, number, number, number];
};
/** A level rectangle as fractions of a box: x, y, width, height. */
export type Room = [number, number, number, number];

export type ShapeCategory = "Basic" | "Arrows" | "Flowchart" | "Callouts and more";
export type ShapeDef = {
  id: string;
  label: string;
  category: ShapeCategory;
  /** Default size for a click without a drag. */
  size: [number, number];
  /** Drawn by the engine as this type. */
  native?: "rectangle" | "diamond" | "ellipse";
  /** A regular polygon whose number of sides can be changed. */
  sides?: number;
  /** Open shapes (brackets) have no fill and no text. */
  open?: boolean;
  /** It is known by its proportions, so writing in it keeps them. Regular polygons always do. */
  keeps?: boolean;
  /** Decoration across the top, as a fraction of the height, that text stays clear of. */
  rim?: number;
  geometry?: (w: number, h: number, sides?: number) => Geometry;
  hint?: string;
};

// ---------------------------------------------------------------------------
// Geometry

const close = (p: Pt[]): Pt[] => [...p, p[0]];
/** Stretches unit points (any range) to fill w × h. */
function fit(points: Pt[], w: number, h: number): Pt[] {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return points.map(([x, y]) => [((x - x0) / (x1 - x0 || 1)) * w, ((y - y0) / (y1 - y0 || 1)) * h]);
}
const unit = (p: Pt[], w: number, h: number): Pt[] => p.map(([x, y]) => [x * w, y * h]);
const around = (n: number, f: (t: number) => Pt): Pt[] => Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2));

export function regular(sides: number, w: number, h: number): Pt[] {
  return close(fit(around(sides, (t) => [Math.cos(t - Math.PI / 2), Math.sin(t - Math.PI / 2)]), w, h));
}
function star(w: number, h: number): Pt[] {
  return close(fit(around(10, (t) => {
    const r = Math.round((t / (Math.PI * 2)) * 10) % 2 ? 0.4 : 1;
    return [r * Math.cos(t - Math.PI / 2), r * Math.sin(t - Math.PI / 2)];
  }), w, h));
}
function cloud(w: number, h: number): Pt[] {
  const bumps = 8;
  return close(fit(around(96, (t) => {
    const r = 0.84 + 0.16 * Math.abs(Math.sin((t * bumps) / 2));
    return [r * Math.cos(t), r * Math.sin(t)];
  }), w, h));
}
function arc(cx: number, cy: number, rx: number, ry: number, from: number, to: number, n = 16): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = from + ((to - from) * i) / n;
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
  });
}
const P = Math.PI;
/** The classic heart curve: two even lobes, a soft cleft and a point straight below it. */
function heart(w: number, h: number): Pt[] {
  return close(fit(around(72, (t) => [16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]), w, h));
}
/** A block arrow pointing right, turned to face any way. */
const RIGHT: Pt[] = [[0, 0.28], [0.62, 0.28], [0.62, 0], [1, 0.5], [0.62, 1], [0.62, 0.72], [0, 0.72]];
const turned = (face: "right" | "left" | "up" | "down"): Pt[] =>
  RIGHT.map(([x, y]): Pt => (face === "right" ? [x, y] : face === "left" ? [1 - x, y] : face === "up" ? [y, 1 - x] : [y, x]));
const blockArrow = (face: "right" | "left" | "up" | "down") => (w: number, h: number): Geometry => ({ outline: { points: close(unit(turned(face), w, h)), closed: true } });
/** A square box with a mark inside, drawn with the box's own stroke. */
const checkbox = (mark: Pt[][]) => (w: number, h: number): Geometry => ({
  outline: { points: close(unit([[0, 0], [1, 0], [1, 1], [0, 1]], w, h)), closed: true },
  extras: mark.map((m) => ({ points: unit(m, w, h), closed: false })),
});

export const SHAPES: ShapeDef[] = [
  // Basic
  { id: "rectangle", label: "Rectangle", category: "Basic", size: [160, 100], native: "rectangle" },
  { id: "ellipse", label: "Ellipse", category: "Basic", size: [160, 100], native: "ellipse", hint: "An oval. For a capsule, use Terminator in Flowchart." },
  { id: "circle", label: "Circle", category: "Basic", size: [120, 120], native: "ellipse", keeps: true, hint: "Hold Shift while dragging to keep any shape in proportion." },
  { id: "diamond", label: "Diamond", category: "Basic", size: [160, 110], native: "diamond" },
  { id: "triangle", label: "Triangle", category: "Basic", size: [140, 120], geometry: (w, h) => ({ outline: { points: close(unit([[0.5, 0], [1, 1], [0, 1]], w, h)), closed: true } }) },
  { id: "right-triangle", label: "Right triangle", category: "Basic", size: [140, 120], geometry: (w, h) => ({ outline: { points: close(unit([[0, 0], [1, 1], [0, 1]], w, h)), closed: true } }) },
  { id: "pentagon", label: "Pentagon", category: "Basic", size: [130, 125], sides: 5 },
  { id: "hexagon", label: "Hexagon", category: "Basic", size: [140, 122], sides: 6 },
  { id: "heptagon", label: "Heptagon", category: "Basic", size: [135, 130], sides: 7 },
  { id: "octagon", label: "Octagon", category: "Basic", size: [130, 130], sides: 8 },
  { id: "trapezoid", label: "Trapezoid", category: "Basic", size: [170, 100], geometry: (w, h) => ({ outline: { points: close(unit([[0.2, 0], [0.8, 0], [1, 1], [0, 1]], w, h)), closed: true } }) },
  { id: "parallelogram", label: "Parallelogram", category: "Basic", size: [170, 100], geometry: (w, h) => ({ outline: { points: close(unit([[0.22, 0], [1, 0], [0.78, 1], [0, 1]], w, h)), closed: true } }) },
  { id: "rhombus", label: "Rhombus", category: "Basic", size: [180, 100], native: "diamond" },
  { id: "quadrilateral", label: "Slanted quadrilateral", category: "Basic", size: [160, 120], geometry: (w, h) => ({ outline: { points: close(unit([[0.16, 0], [1, 0.1], [0.86, 1], [0, 0.88]], w, h)), closed: true } }) },
  { id: "star", label: "Star", category: "Basic", size: [130, 124], keeps: true, geometry: (w, h) => ({ outline: { points: star(w, h), closed: true } }) },
  { id: "semicircle", label: "Semicircle", category: "Basic", size: [160, 80], keeps: true, geometry: (w, h) => ({ outline: { points: close(arc(w / 2, h, w / 2, h, P, 2 * P, 32)), closed: true } }) },
  { id: "polygon", label: "Polygon", category: "Basic", size: [130, 130], sides: 9, hint: "Any number of sides, from 3 to 12, in the panel." },
  { id: "cloud", label: "Cloud", category: "Basic", size: [180, 120], geometry: (w, h) => ({ outline: { points: cloud(w, h), closed: true } }) },
  // Arrows
  { id: "block-arrow", label: "Right arrow", category: "Arrows", size: [170, 90], geometry: blockArrow("right") },
  { id: "left-arrow", label: "Left arrow", category: "Arrows", size: [170, 90], geometry: blockArrow("left") },
  { id: "up-arrow", label: "Up arrow", category: "Arrows", size: [90, 170], geometry: blockArrow("up") },
  { id: "down-arrow", label: "Down arrow", category: "Arrows", size: [90, 170], geometry: blockArrow("down") },
  {
    id: "double-arrow",
    label: "Double arrow",
    category: "Arrows",
    size: [190, 90],
    geometry: (w, h) => ({ outline: { points: close(unit([[0, 0.5], [0.24, 0], [0.24, 0.28], [0.76, 0.28], [0.76, 0], [1, 0.5], [0.76, 1], [0.76, 0.72], [0.24, 0.72], [0.24, 1]], w, h)), closed: true } }),
  },
  // Flowchart
  { id: "process", label: "Process", category: "Flowchart", size: [170, 90], native: "rectangle" },
  { id: "decision", label: "Decision", category: "Flowchart", size: [170, 110], native: "diamond" },
  {
    id: "terminator",
    label: "Terminator",
    category: "Flowchart",
    size: [170, 70],
    hint: "A capsule: the start or end of a flow.",
    geometry: (w, h) => {
      const r = Math.min(h / 2, w / 2);
      return { outline: { points: close([...arc(w - r, h / 2, r, h / 2, -P / 2, P / 2), ...arc(r, h / 2, r, h / 2, P / 2, (3 * P) / 2)]), closed: true } };
    },
  },
  {
    id: "document",
    label: "Document",
    category: "Flowchart",
    size: [160, 100],
    geometry: (w, h) => {
      const wave = Array.from({ length: 25 }, (_, i): Pt => [w * (1 - i / 24), h * (0.86 + 0.09 * Math.sin((i / 24) * 2 * P))]);
      return { outline: { points: close([[0, 0], [w, 0], ...wave]), closed: true }, text: [0, 0, 1, 0.82] };
    },
  },
  { id: "io", label: "Input / output", category: "Flowchart", size: [170, 90], geometry: (w, h) => ({ outline: { points: close(unit([[0.2, 0], [1, 0], [0.8, 1], [0, 1]], w, h)), closed: true } }) },
  {
    id: "predefined",
    label: "Predefined process",
    category: "Flowchart",
    size: [170, 90],
    native: "rectangle",
    geometry: (w, h) => ({ outline: { points: [], closed: false }, extras: [0.1, 0.9].map((f) => ({ points: [[f * w, 0], [f * w, h]] as Pt[], closed: false })), text: [0.1, 0, 0.8, 1] }),
  },
  {
    id: "database",
    label: "Database",
    category: "Flowchart",
    size: [120, 140],
    rim: 0.24,
    geometry: (w, h) => {
      const ry = Math.min(h * 0.12, w * 0.25);
      return {
        outline: { points: close([[0, ry], [0, h - ry], ...arc(w / 2, h - ry, w / 2, ry, P, 0), [w, ry], ...arc(w / 2, ry, w / 2, ry, 0, -P)]), closed: true },
        extras: [{ points: arc(w / 2, ry, w / 2, ry, P, 0), closed: false }],
      };
    },
  },
  // Callouts and more
  {
    id: "speech",
    label: "Speech bubble",
    category: "Callouts and more",
    size: [180, 120],
    geometry: (w, h) => ({ outline: { points: close(unit([[0, 0], [1, 0], [1, 0.75], [0.42, 0.75], [0.2, 1], [0.24, 0.75], [0, 0.75]], w, h)), closed: true }, text: [0, 0, 1, 0.75] }),
  },
  {
    id: "thought",
    label: "Thought bubble",
    category: "Callouts and more",
    size: [180, 130],
    geometry: (w, h) => ({
      outline: { points: cloud(w, h * 0.76), closed: true },
      extraEllipses: [
        [w * 0.16, h * 0.78, w * 0.11, h * 0.1],
        [w * 0.06, h * 0.91, w * 0.07, h * 0.09],
      ],
      text: [0, 0, 1, 0.76],
    }),
  },
  { id: "heart", label: "Heart", category: "Callouts and more", size: [130, 118], keeps: true, geometry: (w, h) => ({ outline: { points: heart(w, h), closed: true }, text: [0.18, 0.12, 0.64, 0.5] }) },
  { id: "checkbox-checked", label: "Checked box", category: "Callouts and more", size: [80, 80], keeps: true, geometry: checkbox([[[0.22, 0.52], [0.42, 0.72], [0.78, 0.3]]]) },
  { id: "checkbox-crossed", label: "Crossed box", category: "Callouts and more", size: [80, 80], keeps: true, geometry: checkbox([[[0.26, 0.26], [0.74, 0.74]], [[0.74, 0.26], [0.26, 0.74]]]) },
  { id: "bracket", label: "Bracket", category: "Callouts and more", size: [30, 140], open: true, geometry: (w, h) => ({ outline: { points: unit([[1, 0], [0, 0], [0, 1], [1, 1]], w, h), closed: false } }) },
  {
    id: "brace",
    label: "Brace",
    category: "Callouts and more",
    size: [34, 140],
    open: true,
    geometry: (w, h) => ({ outline: { points: unit([[1, 0], [0.5, 0.06], [0.5, 0.44], [0, 0.5], [0.5, 0.56], [0.5, 0.94], [1, 1]], w, h), closed: false, smooth: true } }),
  },
];

export const shapeById = (id: string) => SHAPES.find((s) => s.id === id);

export function geometryOf(def: ShapeDef, w: number, h: number, sides = def.sides): Geometry {
  if (def.geometry) return def.geometry(w, h, sides);
  return { outline: { points: regular(sides ?? 6, w, h), closed: true } };
}

/** An SVG path for the picker, from the same geometry that is drawn. */
export function previewPath(def: ShapeDef, w: number, h: number): string {
  const d = (p: Path) => (p.points.length ? `M${p.points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}` : "");
  if (def.native === "rectangle" && def.id !== "predefined") return `M0 0H${w}V${h}H0Z`;
  if (def.native === "diamond") return `M${w / 2} 0L${w} ${h / 2}L${w / 2} ${h}L0 ${h / 2}Z`;
  if (def.native === "ellipse") return `M0 ${h / 2}A${w / 2} ${h / 2} 0 1 0 ${w} ${h / 2}A${w / 2} ${h / 2} 0 1 0 0 ${h / 2}`;
  const g = geometryOf(def, w, h);
  const box = def.native === "rectangle" ? `M0 0H${w}V${h}H0Z` : "";
  const dots = (g.extraEllipses ?? []).map(([x, y, ew, eh]) => `M${x} ${y + eh / 2}a${ew / 2} ${eh / 2} 0 1 0 ${ew} 0a${ew / 2} ${eh / 2} 0 1 0 ${-ew} 0`);
  return [box, d(g.outline), ...(g.extras ?? []).map(d), ...dots].join("");
}

// ---------------------------------------------------------------------------
// On the board

type ShapeData = { kind: string; sides?: number };
export const shapeOf = (e: ExcalidrawElement) => (e.customData as { drawlithShape?: ShapeData } | undefined)?.drawlithShape;
/** The invisible box that holds a shape's text and connections. */
export const isHiddenBox = (e: ExcalidrawElement) => !!(e.customData as { drawlithHidden?: boolean } | undefined)?.drawlithHidden;
/** Where a shape's text goes: its hidden box, or the shape itself when it is a native container. */
export const isShapeLabel = (e: ExcalidrawElement) => !!(e.customData as { drawlithLabel?: boolean } | undefined)?.drawlithLabel;

export function shapeLabel(e: ExcalidrawElement) {
  const s = shapeOf(e);
  if (!s) return undefined;
  const def = shapeById(s.kind);
  if (!def?.sides) return def?.label;
  // Named by its sides when they have a name (a hexagon given eight sides is an octagon).
  return SHAPES.find((d) => d.sides === s.sides && d.id !== "polygon")?.label ?? `Polygon, ${s.sides} sides`;
}

type Style = Pick<AppState, "currentItemStrokeColor" | "currentItemBackgroundColor" | "currentItemFillStyle" | "currentItemStrokeWidth" | "currentItemStrokeStyle" | "currentItemRoughness" | "currentItemOpacity" | "currentItemRoundness">;
const shift = (points: Pt[], x: number, y: number) => {
  const [ox, oy] = points[0];
  // The engine takes a line's size as given, so it must match its points.
  const span = (i: 0 | 1) => Math.max(...points.map((p) => p[i])) - Math.min(...points.map((p) => p[i]));
  return { x: x + ox, y: y + oy, width: span(0), height: span(1), points: points.map(([px, py]) => [px - ox, py - oy] as Pt) };
};

/** The elements of a shape at (x, y), w × h, in the current style. One group; the first element is what gets selected. */
export function shapeElements(def: ShapeDef, x: number, y: number, w: number, h: number, s: Style): ExcalidrawElement[] {
  const group = crypto.randomUUID();
  const ink = {
    strokeColor: s.currentItemStrokeColor,
    backgroundColor: def.open ? "transparent" : s.currentItemBackgroundColor,
    fillStyle: s.currentItemFillStyle,
    strokeWidth: s.currentItemStrokeWidth,
    strokeStyle: s.currentItemStrokeStyle,
    roughness: s.currentItemRoughness,
    opacity: s.currentItemOpacity,
  };
  const data = { drawlithShape: { kind: def.id, ...(def.sides ? { sides: def.sides } : {}) } };
  const corners = s.currentItemRoundness === "round" ? { type: 3 } : null;
  const skeletons: Record<string, unknown>[] = [];
  const g = def.native && def.id !== "predefined" ? undefined : geometryOf(def, w, h);
  if (def.native) {
    skeletons.push({ type: def.native, x, y, width: w, height: h, ...ink, roundness: def.native === "rectangle" ? corners : def.native === "diamond" && corners ? { type: 2 } : null, customData: { ...data, drawlithLabel: true } });
  } else {
    const o = g!.outline;
    skeletons.push({ type: "line", ...shift(o.points, x, y), ...ink, roundness: o.smooth ? { type: 2 } : null, customData: data });
  }
  for (const extra of g?.extras ?? []) skeletons.push({ type: "line", ...shift(extra.points, x, y), ...ink, backgroundColor: "transparent", roundness: extra.smooth ? { type: 2 } : null, customData: { drawlithShapePart: true } });
  for (const [ex, ey, ew, eh] of g?.extraEllipses ?? []) skeletons.push({ type: "ellipse", x: x + ex, y: y + ey, width: ew, height: eh, ...ink, roundness: null, customData: { drawlithShapePart: true } });
  if (!def.native && !def.open) {
    const [fx, fy, fw, fh] = g!.text ?? [0, 0, 1, 1];
    skeletons.push({
      type: "rectangle",
      x: x + fx * w,
      y: y + fy * h,
      width: fw * w,
      height: fh * h,
      strokeColor: "transparent",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 1,
      roughness: 0,
      opacity: 100,
      roundness: null,
      customData: { drawlithHidden: true, drawlithLabel: true },
    });
  }
  const many = skeletons.length > 1;
  return (convertToExcalidrawElements(skeletons as never) as ExcalidrawElement[]).map((e) => (many ? ({ ...e, groupIds: [group] } as ExcalidrawElement) : e));
}

/** Gives a regular polygon a new number of sides, keeping its place and size. */
export function withSides(e: ExcalidrawElement, sides: number): ExcalidrawElement {
  const s = shapeOf(e);
  if (!s?.sides || e.type !== "line") return e;
  const n = Math.max(3, Math.min(12, Math.round(sides)));
  const pts = regular(n, e.width, e.height);
  // The outline's origin is its first point; keep the shape's box where it was.
  const [minX, minY] = [Math.min(...e.points.map((p) => p[0])), Math.min(...e.points.map((p) => p[1]))];
  const moved = shift(pts, e.x + minX, e.y + minY);
  return newElementWith(e, { ...moved, customData: { ...e.customData, drawlithShape: { ...s, sides: n } } } as never) as ExcalidrawElement;
}

// ---------------------------------------------------------------------------
// Where a shape's text can go

/** The largest level rectangle inside an outline given in fractions of its box, below `top`. */
export function roomIn(points: readonly Pt[], top = 0): Room {
  const near = 1e-4;
  // The outline is straight between these rows, so the widths at them say everything.
  const rows = [top + near, 1 - near, ...Array.from({ length: 23 }, (_, i) => (i + 1) / 24), ...points.flatMap(([, y]) => [y - near, y + near])]
    .filter((y) => y > top && y < 1)
    .sort((a, b) => a - b)
    .map((y) => {
      const xs: number[] = [];
      points.forEach(([x1, y1], i) => {
        const [x2, y2] = points[(i + 1) % points.length];
        if (y1 > y !== y2 > y) xs.push(Math.min(1, Math.max(0, x1 + ((y - y1) / (y2 - y1)) * (x2 - x1))));
      });
      xs.sort((a, b) => a - b);
      let [l, r] = [0, 0];
      for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > r - l) [l, r] = [xs[i], xs[i + 1]];
      return { y, l, r };
    });
  let best: Room = [0, top, 1, 1 - top];
  let most = 0;
  for (let i = 0; i < rows.length; i++) {
    let { l, r } = rows[i];
    for (let j = i + 1; j < rows.length; j++) {
      l = Math.max(l, rows[j].l);
      r = Math.min(r, rows[j].r);
      if (r <= l) break;
      const h = rows[j].y - rows[i].y;
      if ((r - l) * h > most) {
        most = (r - l) * h;
        best = [l, rows[i].y, r - l, h];
      }
    }
  }
  return best;
}

const isOutline = (e: ExcalidrawElement): e is ExcalidrawLinearElement => e.type === "line" && !!shapeOf(e);
/** The middle of a line's points, from its origin. */
function pointsMiddle(e: ExcalidrawLinearElement) {
  const at = (i: 0 | 1) => {
    const v = e.points.map((p) => p[i]);
    return (Math.min(...v) + Math.max(...v)) / 2;
  };
  return [at(0), at(1)] as const;
}
function middle(e: ExcalidrawElement): Pt {
  if (e.type !== "line") return [e.x + e.width / 2, e.y + e.height / 2];
  const [mx, my] = pointsMiddle(e);
  return [e.x + mx, e.y + my];
}
const turn = ([x, y]: Pt, a: number): Pt => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
/** From the middle of a shape's text box to the middle of one of its parts, as if neither were turned. */
const offset = (box: ExcalidrawElement, part: ExcalidrawElement) => {
  const [a, b] = [middle(box), middle(part)];
  return turn([b[0] - a[0], b[1] - a[1]], -box.angle);
};

/** The rest of the shape a text box belongs to: its outline and decoration. */
export function shapeParts(box: ExcalidrawElement, elements: readonly ExcalidrawElement[]) {
  const g = box.groupIds[0];
  if (!g || !(isHiddenBox(box) || shapeOf(box)?.kind === "predefined")) return [];
  const parts = elements.filter((e) => !e.isDeleted && e.id !== box.id && e.groupIds[0] === g && (shapeOf(e) || (e.customData as { drawlithShapePart?: boolean } | undefined)?.drawlithShapePart));
  // Several shapes regrouped as one: there is no telling whose parts are whose.
  return parts.filter((e) => shapeOf(e)).length > (isHiddenBox(box) ? 1 : 0) ? [] : parts;
}

const rooms = new WeakMap<object, Room>();
/** The part of a shape's text box that is inside its outline; undefined where all of it is. */
export function roomFor(box: ExcalidrawElement, parts: readonly ExcalidrawElement[]): Room | undefined {
  if (parts.length && shapeOf(box)?.kind === "predefined") return [0.1, 0, 0.8, 1];
  const outline = parts.find(isOutline);
  if (!outline) return undefined;
  // Resizing scales the box and the outline together, so the fractions last as long as the points.
  const known = rooms.get(outline.points);
  if (known) return known;
  const [mx, my] = pointsMiddle(outline);
  const [ox, oy] = offset(box, outline);
  const points = outline.points.map(([x, y]): Pt => [(x - mx + ox) / (box.width || 1) + 0.5, (y - my + oy) / (box.height || 1) + 0.5]);
  const room = roomIn(points, shapeById(shapeOf(outline)!.kind)?.rim);
  rooms.set(outline.points, room);
  return room;
}

/** Whether a shape starts out keeping its proportions as you write: circles and regular polygons do. */
export function keepsProportions(box: ExcalidrawElement, parts: readonly ExcalidrawElement[]) {
  const s = shapeOf(parts.find(isOutline) ?? box);
  const def = s && shapeById(s.kind);
  return !!(def?.sides || def?.keeps) || (box.type === "ellipse" && Math.abs(box.width / (box.height || 1) - 1) < 0.02);
}

/** A part of a shape after its text box, around the same middle, changed size. */
export function scalePart(part: ExcalidrawElement, box: ExcalidrawElement, sx: number, sy: number) {
  const [ox, oy] = offset(box, part);
  const [dx, dy] = turn([ox * sx, oy * sy], box.angle);
  const [bx, by] = middle(box);
  const [w, h] = [part.width * sx, part.height * sy];
  if (part.type !== "line") return newElementWith(part, { x: bx + dx - w / 2, y: by + dy - h / 2, width: w, height: h } as never) as ExcalidrawElement;
  const [mx, my] = pointsMiddle(part);
  return newElementWith(part, { x: bx + dx - mx * sx, y: by + dy - my * sy, width: w, height: h, points: part.points.map(([x, y]) => [x * sx, y * sy]) } as never) as ExcalidrawElement;
}

/**
 * The text box back over its outline. Before fitting modes, a long text stretched the hidden box
 * alone and left the outline behind; choosing a mode puts that right.
 */
export function boxOnOutline(box: ExcalidrawElement, parts: readonly ExcalidrawElement[]): ExcalidrawElement {
  const outline = parts.find(isOutline);
  const def = outline && shapeById(shapeOf(outline)!.kind);
  if (!outline || !def || !isHiddenBox(box) || (box.width <= outline.width * 1.02 && box.height <= outline.height * 1.02)) return box;
  const g = geometryOf(def, outline.width, outline.height);
  // The outline may be only part of the shape (a thought bubble's cloud).
  const own = g.outline.points;
  const span = (i: 0 | 1) => [Math.min(...own.map((p) => p[i])), Math.max(...own.map((p) => p[i]))];
  const [[x1, x2], [y1, y2]] = [span(0), span(1)];
  const [kx, ky] = [outline.width / (x2 - x1 || 1), outline.height / (y2 - y1 || 1)];
  const [fx, fy, fw, fh] = g.text ?? [0, 0, 1, 1];
  const [w, h] = [fw * outline.width * kx, fh * outline.height * ky];
  const [dx, dy] = turn([(fx * outline.width - (x1 + x2) / 2) * kx + w / 2, (fy * outline.height - (y1 + y2) / 2) * ky + h / 2], outline.angle);
  const [cx, cy] = middle(outline);
  rooms.delete(outline.points);
  return newElementWith(box, { x: cx + dx - w / 2, y: cy + dy - h / 2, width: w, height: h } as never) as ExcalidrawElement;
}

const FILLABLE = new Set(["rectangle", "diamond", "ellipse", "line", "freedraw", "embeddable", "iframe"]);
/** What a fill reaches: not a shape's hidden text box, its line decoration, or an open shape (a bracket). */
export function takesFill(e: ExcalidrawElement) {
  if (!FILLABLE.has(e.type) || isHiddenBox(e)) return false;
  if (e.type === "line" && (e.customData as { drawlithShapePart?: boolean } | undefined)?.drawlithShapePart) return false;
  const s = shapeOf(e);
  return !(s && shapeById(s.kind)?.open);
}

/** Style actions reach every selected element; the hidden boxes must stay invisible. */
export function keepBoxesHidden(elements: readonly ExcalidrawElement[]) {
  let changed = false;
  const out = elements.map((e) => {
    if (!isHiddenBox(e) || (e.strokeColor === "transparent" && e.backgroundColor === "transparent")) return e;
    changed = true;
    return newElementWith(e, { strokeColor: "transparent", backgroundColor: "transparent" } as never) as ExcalidrawElement;
  });
  return changed ? out : null;
}
