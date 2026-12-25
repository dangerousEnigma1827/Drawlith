import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { pointsOnPath } from "points-on-path";

/**
 * Tabler Icons (MIT), served from our own site and read only when the Icons tab is opened.
 * An icon goes on the board as drawn lines, not as a picture: its colour, weight and hand-drawn look
 * then work like any shape's, and nothing extra is stored.
 */
export type IconShape = readonly [name: string, tags: string, path: string];

let loading: Promise<readonly IconShape[]> | null = null;
export function loadIcons() {
  loading ??= fetch("/icons/tabler.json")
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((d: { icons: IconShape[] }) => d.icons)
    .catch((e) => {
      loading = null; // offline the first time: the next opening tries again
      throw e;
    });
  return loading;
}

/** What you see before searching: the ones diagrams and slides use most. */
const COMMON =
  "user users user-circle building building-store home world cloud server database cpu device-desktop device-laptop device-mobile lock key shield mail message phone bell search settings tool code terminal git-branch bug rocket flag target bulb star heart thumb-up check x alert-triangle info-circle help calendar clock file folder photo camera chart-bar chart-line chart-pie credit-card coin shopping-cart truck map-pin plane car book pencil brush palette link download upload refresh arrow-right arrow-left arrow-up arrow-down robot brain api webhook wifi plug bolt leaf coffee mood-smile".split(" ");

/** Best matches first: the exact name, names with a word starting that way, then tags. */
export function findIcons(icons: readonly IconShape[], query: string, limit = 240): IconShape[] {
  const words = query.toLowerCase().split(/[\s-]+/).filter(Boolean);
  if (!words.length) {
    const byName = new Map(icons.map((i) => [i[0], i]));
    return COMMON.map((n) => byName.get(n)).filter((i) => !!i);
  }
  const whole = words.join("-");
  const scored: [number, IconShape][] = [];
  for (const icon of icons) {
    const parts = icon[0].split("-");
    let score = icon[0] === whole ? -100 : parts.length + (icon[0].startsWith(words[0]) ? 0 : 1);
    const all = words.every((w) => {
      if (parts.includes(w)) return true;
      if (parts.some((p) => p.startsWith(w))) return ((score += 10), true);
      if (icon[1].split(" ").some((t) => t.startsWith(w))) return ((score += 30), true);
      return false;
    });
    if (all) scored.push([score, icon]);
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, i]) => i);
}

const BOX = 24;
/** One line for each stroke of the icon, grouped, `size` board units across. */
export function iconElements([name, , path]: IconShape, size = 72, color = "#1b1d23"): Partial<ExcalidrawElement>[] {
  const k = size / BOX;
  // Curves become short straight steps, too fine to see at this size.
  const strokes = pointsOnPath(path, 0.005, 0.02).filter((s) => s.length > 1);
  const label = name.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
  const group = crypto.randomUUID();
  return strokes.map((pts) => {
    const [x0, y0] = pts[0];
    const points = pts.map(([x, y]) => [(x - x0) * k, (y - y0) * k] as [number, number]);
    // A dot in these icons is a line too short to see: the round pen makes it a dot.
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    return {
      id: crypto.randomUUID(),
      type: "line",
      x: x0 * k,
      y: y0 * k,
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
      points,
      strokeColor: color,
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 4,
      strokeStyle: "solid",
      roughness: 0,
      opacity: 100,
      roundness: null,
      groupIds: strokes.length > 1 ? [group] : [],
      customData: strokes.length > 1 ? { drawlithGroupNames: { 0: label } } : { drawlithName: label },
    } as unknown as Partial<ExcalidrawElement>;
  });
}
