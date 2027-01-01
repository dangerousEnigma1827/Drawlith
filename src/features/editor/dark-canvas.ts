/**
 * Dark mode for the board without changing anyone's colours.
 *
 * The engine draws dark mode by inverting the whole canvas with a CSS filter, which also changes
 * every colour you picked. We switch that filter off (globals.css) and instead swap only the theme's
 * own neutrals as the board is drawn on screen: the default white background, the grid, and the
 * default ink. The dark values are what the engine's filter gave them, so the board looks as before;
 * every colour you choose is drawn exactly. Ink on something light (a note, a yellow box, a board whose
 * background the theme leaves light) stays dark, and ink on a dark board is light in either theme.
 *
 * Which drawing is which: the board's own canvases carry the engine's class; the per-element images
 * the engine caches are tagged by scripts/patch-excalidraw.mjs with their element and theme. Exports
 * draw on untagged canvases (or SVG), so they keep the real colours.
 */

type Seen = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number;
  opacity?: number;
  points?: readonly (readonly [number, number])[];
  containerId?: string | null;
  frameId?: string | null;
  groupIds?: readonly string[];
  backgroundColor?: string;
  fillStyle?: string;
  strokeColor?: string;
  isDeleted?: boolean;
  customData?: Record<string, unknown>;
};
type Tagged = CanvasRenderingContext2D & {
  drawlith?: {
    element?: Seen;
    map?: ReadonlyMap<string, Seen>;
    dark: boolean;
    /** A new frame, whose background comes next. */
    fresh?: boolean;
  };
};

const BACKGROUND: Record<string, string> = { "#ffffff": "#121212" };
const INKS: Record<string, string> = {
  "#1e1e1e": "#d3d3d3", // the engine's default ink
  "#1b1d23": "#d5d4d0", // Drawlith's default ink
};
const GRID: Record<string, string> = {
  "#dddddd": "#2f2f2f", // grid, bold
  "#e5e5e5": "#282828", // grid
};

/** A board's background as the theme shows it. */
export const paperOf = (background: string, dark: boolean) => (dark && BACKGROUND[background.toLowerCase()]) || background;
const isOpaque = (c: string | undefined): c is string => /^#[0-9a-f]{6}$/i.test(c ?? "");
/** Whether a board with this background is light to draw on. A see-through one is the theme's own. */
export const boardIsLight = (background: string, dark: boolean) => {
  const paper = paperOf(background, dark);
  return isOpaque(paper) ? isLightFill(paper) : !dark;
};
/** Ink or a grid line as such a board shows it, for what is drawn outside the engine. */
export const inkOnBoard = (color: string, background: string, dark: boolean) =>
  (!boardIsLight(background, dark) && (INKS[color.toLowerCase()] ?? GRID[color.toLowerCase()])) || color;

/** Light enough that dark ink reads on it. */
export function isLightFill(color: string | undefined) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color ?? "");
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
}

const middleOf = (e: Seen) => [e.x + e.width / 2, e.y + e.height / 2] as const;
const turned = (x: number, y: number, a: number) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)] as const;

/** Between the lines of a hatched fill what is under it shows, and that is most of it. */
export const isHatched = (e: { fillStyle?: string }) => !!e.fillStyle && e.fillStyle !== "solid";

/** Tells whether a point is on a shape's fill, as it is drawn: turned, and round, pointed or any outline. */
function fillOf(e: Seen) {
  const [w, h] = [e.width / 2, e.height / 2];
  const points = e.points;
  if (!points) {
    const [cx, cy] = middleOf(e);
    return (px: number, py: number) => {
      const [x, y] = turned(px - cx, py - cy, -(e.angle ?? 0));
      if (e.type === "ellipse") return (x / w) ** 2 + (y / h) ** 2 <= 1;
      if (e.type === "diamond") return Math.abs(x) / w + Math.abs(y) / h <= 1;
      return Math.abs(x) <= w && Math.abs(y) <= h;
    };
  }
  // shortcut: a rounded outline counts as straight between its points; sample its curve if that shows.
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [mx, my] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  return (px: number, py: number) => {
    const [dx, dy] = turned(px - e.x - mx, py - e.y - my, -(e.angle ?? 0));
    const [x, y] = [dx + mx, dy + my];
    let inside = false;
    points.forEach(([x1, y1], i) => {
      const [x2, y2] = points[(i + 1) % points.length];
      if (y1 > y !== y2 > y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) inside = !inside;
    });
    return inside;
  };
}
/** The engine fills a line only when it ends where it starts. */
const isOpen = (p: Seen["points"]) => !!p && (p.length < 4 || Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) > 8);
const FILLED = new Set(["rectangle", "ellipse", "diamond", "line", "freedraw"]);

/** The fill most of a free text lies on: at points spread over it, the topmost shape filled there. */
export function paperUnder(t: Seen, elements: Iterable<Seen>) {
  const [cx, cy] = middleOf(t);
  const spots = [-0.4, -0.2, 0, 0.2, 0.4].flatMap((x) => [-0.3, 0, 0.3].map((y) => turned(x * t.width, y * t.height, t.angle ?? 0)));
  const papers: (string | undefined)[] = spots.map(() => undefined);
  for (const e of elements) {
    if (e.id === t.id) break;
    const paper = e.backgroundColor;
    if (e.isDeleted || !FILLED.has(e.type) || !paper || isOpen(e.points) || e.customData?.drawlithHide) continue;
    // What is under a see-through fill still shows.
    if (isHatched(e) || paper === "transparent" || /^#[0-9a-f]{8}$/i.test(paper) || (e.opacity ?? 100) < 50) continue;
    // Too far away at any angle. A line's origin can be anywhere on its outline.
    const reach = Math.hypot(e.width, e.height) * (e.points ? 1.5 : 0.5) + Math.hypot(t.width, t.height) / 2;
    const [ex, ey] = middleOf(e);
    if (Math.hypot(ex - cx, ey - cy) > reach) continue;
    const on = fillOf(e);
    spots.forEach(([x, y], i) => {
      if (on(cx + x, cy + y)) papers[i] = paper;
    });
  }
  const count = (p: string | undefined) => papers.filter((q) => q === p).length;
  return papers.reduce((most, p) => (count(p) > count(most) ? p : most), papers[7]);
}

/** The board being drawn: its theme, and whether its background is light. */
let dark = false;
let light = true;

/** Whether default ink stays dark on what this lies on: its box, note, a shape beneath it, its frame, or the board. */
export function inkStaysDark(el: Seen, map: ReadonlyMap<string, Seen> | undefined, onLightBoard: boolean) {
  const frame = el.frameId ? map?.get(el.frameId)?.customData?.drawlithFrameFill : undefined;
  const below = isOpaque(frame as string | undefined) ? isLightFill(frame as string) : onLightBoard;
  if (el.type !== "text" || !map) return below;
  if (el.containerId) {
    const box = map.get(el.containerId);
    return box && !isHatched(box) && isOpaque(box.backgroundColor) ? isLightFill(box.backgroundColor) : below;
  }
  // A text written into a note or text box sits on that container's paper.
  const g = el.groupIds?.[0];
  if (g)
    for (const c of map.values())
      if (!c.isDeleted && c.groupIds?.[0] === g && (c.customData?.drawlithNote === "note" || c.customData?.drawlithTextBox) && !isHatched(c) && isOpaque(c.backgroundColor)) return isLightFill(c.backgroundColor);
  const paper = paperUnder(el, map.values());
  return paper ? isLightFill(paper) : below;
}

/** The same elements with the theme's own inks as the board shows them, for a picture of it. Every other colour stays. */
export function asShown<T extends Seen>(elements: readonly T[], background: string, dark: boolean): T[] {
  const onLight = boardIsLight(background, dark);
  if (!dark && onLight) return [...elements];
  const map = new Map<string, Seen>(elements.map((e) => [e.id, e]));
  return elements.map((e) => {
    const ink = (c: string | undefined) => INKS[c?.toLowerCase() ?? ""];
    const fx = e.customData?.drawlithFx as { text?: { runs?: { mark: { c?: string } }[] } } | undefined;
    const runs = fx?.text?.runs;
    const inRuns = runs?.some((r) => ink(r.mark.c));
    if (!(ink(e.strokeColor) || ink(e.backgroundColor) || inRuns) || inkStaysDark(e, map, onLight)) return e;
    return {
      ...e,
      strokeColor: ink(e.strokeColor) ?? e.strokeColor,
      backgroundColor: ink(e.backgroundColor) ?? e.backgroundColor,
      ...(inRuns ? { customData: { ...e.customData, drawlithFx: { ...fx, text: { ...fx!.text, runs: runs!.map((r) => (ink(r.mark.c) ? { ...r, mark: { ...r.mark, c: ink(r.mark.c) } } : r)) } } } } : {}),
    };
  });
}

/** Changes when something needs its other ink, so that it is drawn again: on a new background, or a text on a new fill. */
export function inkKey(e: Seen, map: ReadonlyMap<string, Seen>) {
  if (!dark && light) return "";
  if (e.type !== "text" || !INKS[e.strokeColor?.toLowerCase() ?? ""]) return `${light}`;
  return `${light}${inkStaysDark(e, map, light)}`;
}

/** A colour as it is drawn now, or undefined when it stays as it is. */
function swapped(v: string, tag: NonNullable<Tagged["drawlith"]>) {
  if (!tag.dark && light) return;
  if (!tag.element) return light ? undefined : (INKS[v] ?? GRID[v]);
  return INKS[v] && !inkStaysDark(tag.element, tag.map, light) ? INKS[v] : undefined;
}

let installed = false;
export function installDarkCanvas() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const proto = CanvasRenderingContext2D.prototype;

  // The board's canvas starts each frame by resetting its transform: note its theme then.
  const setTransform = proto.setTransform;
  proto.setTransform = function (this: Tagged, ...args: unknown[]) {
    const c = this.canvas;
    if (c instanceof HTMLCanvasElement && c.classList.contains("excalidraw__canvas") && !c.classList.contains("interactive")) {
      dark = !!c.closest(".theme--dark");
      this.drawlith = { dark, fresh: true };
    }
    return (setTransform as (...a: unknown[]) => void).apply(this, args);
  } as typeof proto.setTransform;

  for (const name of ["fillStyle", "strokeStyle"] as const) {
    const d = Object.getOwnPropertyDescriptor(proto, name)!;
    Object.defineProperty(proto, name, {
      ...d,
      set(this: Tagged, v: string | CanvasGradient | CanvasPattern) {
        const tag = this.drawlith;
        d.set!.call(this, (typeof v === "string" && tag && swapped(v.toLowerCase(), tag)) || v);
      },
    });
  }

  const fillRect = proto.fillRect;
  proto.fillRect = function (this: Tagged, x: number, y: number, w: number, h: number) {
    if (this.drawlith?.fresh) {
      this.drawlith.fresh = false;
      if (typeof this.fillStyle === "string") light = boardIsLight(this.fillStyle, dark);
    }
    const bg = x === 0 && y === 0 && this.drawlith?.dark && !this.drawlith.element && typeof this.fillStyle === "string" ? BACKGROUND[this.fillStyle] : undefined;
    if (!bg) return fillRect.call(this, x, y, w, h);
    const was = this.fillStyle;
    this.fillStyle = bg;
    fillRect.call(this, x, y, w, h);
    this.fillStyle = was;
  };
}
