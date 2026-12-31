import type { ExcalidrawElement, ExcalidrawLinearElement } from "@excalidraw/excalidraw/element/types";

/**
 * Lines and arrows lean towards level, upright and diagonal while an end is drawn or dragged. The end
 * keeps its distance along the angle and only its small drift to the side is taken out, so it never
 * jumps; past that drift it is free again at once. The engine asks here from its own pointer handling
 * (see scripts/patch-excalidraw.mjs) and does Shift's exact 15° steps itself.
 */
type Point = readonly [number, number];
type Keys = { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean };
type App = { state: { zoom: { value: number }; multiElement: unknown }; getEffectiveGridSize(): number | null };

const STEP = Math.PI / 4;
/** How far off an angle still counts: this many degrees, and never more than this many screen pixels. */
const LEAN = Math.tan((4 * Math.PI) / 180);
const DRIFT = 7;
/** The engine closes a path whose ends are this near, in screen pixels. */
const CLOSES = 8;

/** The vector on the nearest 45° line, if it is within `drift` of it. */
export function lean(dx: number, dy: number, drift: number): Point | undefined {
  const angle = Math.round(Math.atan2(dy, dx) / STEP) * STEP;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const along = dx * cos + dy * sin;
  const aside = Math.abs(dy * cos - dx * sin);
  if (aside > drift || aside > along * LEAN) return undefined;
  // Exactly level or upright, not off by a rounding error.
  return [Math.abs(cos) < 1e-9 ? 0 : along * cos, Math.abs(sin) < 1e-9 ? 0 : along * sin];
}

const turn = ([x, y]: Point, by: number): Point => [x * Math.cos(by) - y * Math.sin(by), x * Math.sin(by) + y * Math.cos(by)];

/** Where an end of a line goes, given as the engine would put it (in the line's own space); nothing to leave it there. */
export function snapLine(e: ExcalidrawLinearElement, index: number, at: Point, keys: Keys, app: App): Point | undefined {
  // Elbow arrows route themselves, the grid places points already, and Ctrl means no snapping.
  if (("elbowed" in e && e.elbowed) || keys.shiftKey || keys.ctrlKey || keys.metaKey || app.getEffectiveGridSize()) return undefined;
  const last = e.points.length - 1;
  // A bend belongs to two segments: leave it free.
  if (index > 0 && index < last) return undefined;
  const from = e.points[index === 0 ? 1 : index - 1];
  if (!from) return undefined;
  const zoom = app.state.zoom.value;
  const other = e.points[index === 0 ? last : 0];
  if (last > 1 && Math.hypot(at[0] - other[0], at[1] - other[1]) <= CLOSES / zoom) return undefined;
  // Point by point, the engine ends the path on a second click within 8 board units of the last point.
  const drift = app.state.multiElement ? Math.min(DRIFT / zoom, DRIFT) : DRIFT / zoom;
  const [dx, dy] = turn([at[0] - from[0], at[1] - from[1]], e.angle);
  const snapped = lean(dx, dy, drift);
  if (!snapped) return undefined;
  const [x, y] = turn(snapped, -e.angle);
  return [from[0] + x, from[1] + y];
}

/** The same for a line or arrow turned by its handle: it is the way a straight one points that is level, not its box. */
export function snapTurn(e: ExcalidrawElement, angle: number): number | undefined {
  if (e.type !== "line" && e.type !== "arrow") return undefined;
  const [from, to] = e.points;
  const own = e.points.length === 2 ? Math.atan2(to[1] - from[1], to[0] - from[0]) : 0;
  const near = Math.round((angle + own) / STEP) * STEP - own;
  return Math.abs(angle - near) <= Math.PI / 60 ? near : undefined;
}
