import { convertToExcalidrawElements, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawLinearElement } from "@excalidraw/excalidraw/element/types";
import type { AppState } from "@excalidraw/excalidraw/types";
import { geometryOf, regular, SHAPES, shapeById, type Pt, type Room, type ShapeDef } from "./shape-defs";

/**
 * The shape library. Shapes the engine draws itself (rectangle, ellipse, diamond) stay native.
 * Every other shape is a group of two engine elements: an outline (a closed line, which the engine
 * fills, sketches, resizes, rotates and exports like any line) and an invisible box over the same
 * area that holds the shape's text and takes arrow connections. A few add decoration (the top of a
 * cylinder, the bars of a predefined process). Nothing here is drawn by Drawlith itself, so every
 * engine feature keeps working.
 */

export { previewPath, regular, SHAPES, shapeById, type Room, type ShapeCategory, type ShapeDef } from "./shape-defs";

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
