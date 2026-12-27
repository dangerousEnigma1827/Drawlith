/**
 * Dark mode for the board without changing anyone's colours.
 *
 * The engine draws dark mode by inverting the whole canvas with a CSS filter, which also changes
 * every colour you picked. We switch that filter off (globals.css) and instead swap only the theme's
 * own neutrals as the board is drawn on screen: the default white background, the grid, and the
 * default ink. The dark values are what the engine's filter gave them, so the board looks as before;
 * every colour you choose is drawn exactly. Ink on a light fill (a note, a yellow box) stays dark.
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
  points?: readonly (readonly [number, number])[];
  containerId?: string | null;
  frameId?: string | null;
  groupIds?: readonly string[];
  backgroundColor?: string;
  strokeColor?: string;
  isDeleted?: boolean;
  customData?: Record<string, unknown>;
};
type Tagged = CanvasRenderingContext2D & {
  drawlith?: {
    element?: Seen;
    map?: ReadonlyMap<string, Seen>;
    dark: boolean;
  };
};

const BACKGROUND: Record<string, string> = { "#ffffff": "#121212" };
const NEUTRALS: Record<string, string> = {
  "#1e1e1e": "#d3d3d3", // the engine's default ink
  "#1b1d23": "#d5d4d0", // Drawlith's default ink
  "#dddddd": "#2f2f2f", // grid, bold
  "#e5e5e5": "#282828", // grid
};

/** Light enough that dark ink reads on it. */
export function isLightFill(color: string | undefined) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color ?? "");
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
}

/**
 * The fill a free text lies on: the topmost filled shape under its middle, if any.
 * shortcut: goes by each shape's level box, so near the corner of a turned or pointed shape it can be
 * wrong; use the engine's hit test if that shows.
 */
export function paperUnder(t: Seen, elements: Iterable<Seen>) {
  const [x, y] = [t.x + t.width / 2, t.y + t.height / 2];
  let paper: string | undefined;
  for (const e of elements) {
    if (e.id === t.id) break;
    if (e.isDeleted || e.type === "text" || !e.backgroundColor || e.backgroundColor === "transparent") continue;
    const [px, py] = e.points?.length ? [Math.min(...e.points.map((p) => p[0])), Math.min(...e.points.map((p) => p[1]))] : [0, 0];
    if (x >= e.x + px && x <= e.x + px + e.width && y >= e.y + py && y <= e.y + py + e.height) paper = e.backgroundColor;
  }
  return paper;
}

/** The board is being drawn dark. */
let dark = false;
/** Changes when a free text comes to lie on a light fill, or leaves it, so that it is drawn again in its other ink. */
export const inkKey = (e: Seen, map: ReadonlyMap<string, Seen>) =>
  dark && e.type === "text" && !e.containerId && NEUTRALS[e.strokeColor?.toLowerCase() ?? ""] ? (paperUnder(e, map.values()) ?? "") : "";

function inkStaysDark(tag: NonNullable<Tagged["drawlith"]>) {
  const el = tag.element;
  if (!el) return false;
  // What lies on a frame with a light background of its own keeps its ink, unless its own box is dark.
  const frame = el.frameId ? tag.map?.get(el.frameId) : undefined;
  const onFrame = isLightFill(frame?.customData?.drawlithFrameFill as string | undefined);
  if (el.type !== "text") return onFrame;
  const box = el.containerId ? tag.map?.get(el.containerId)?.backgroundColor : undefined;
  if (el.containerId) return box && box !== "transparent" ? isLightFill(box) : onFrame;
  // A text written into a note or text box sits on that container's paper.
  const g = el.groupIds?.[0];
  const onPaper = () => {
    const paper = tag.map && paperUnder(el, tag.map.values());
    return paper ? isLightFill(paper) : onFrame;
  };
  if (!g || !tag.map) return onPaper();
  for (const c of tag.map.values())
    if (!c.isDeleted && c.groupIds?.[0] === g && (c.customData?.drawlithNote === "note" || c.customData?.drawlithTextBox)) return isLightFill(c.backgroundColor);
  return onPaper();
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
      this.drawlith = { dark };
    }
    return (setTransform as (...a: unknown[]) => void).apply(this, args);
  } as typeof proto.setTransform;

  for (const name of ["fillStyle", "strokeStyle"] as const) {
    const d = Object.getOwnPropertyDescriptor(proto, name)!;
    Object.defineProperty(proto, name, {
      ...d,
      set(this: Tagged, v: string | CanvasGradient | CanvasPattern) {
        const tag = this.drawlith;
        const swapped = typeof v === "string" && tag?.dark ? NEUTRALS[v.toLowerCase()] : undefined;
        d.set!.call(this, swapped && !inkStaysDark(tag!) ? swapped : v);
      },
    });
  }

  const fillRect = proto.fillRect;
  proto.fillRect = function (this: Tagged, x: number, y: number, w: number, h: number) {
    const bg = x === 0 && y === 0 && this.drawlith?.dark && !this.drawlith.element && typeof this.fillStyle === "string" ? BACKGROUND[this.fillStyle] : undefined;
    if (!bg) return fillRect.call(this, x, y, w, h);
    const was = this.fillStyle;
    this.fillStyle = bg;
    fillRect.call(this, x, y, w, h);
    this.fillStyle = was;
  };
}
