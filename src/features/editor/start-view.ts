/** Where the canvas looks: the engine's own scroll (the board's offset from the screen's corner) and zoom. */
export interface CanvasView {
  scrollX: number;
  scrollY: number;
  zoom: number;
}

/** x1, y1, x2, y2 on the board. */
export type Bounds = readonly [number, number, number, number];

/** Things further apart than this (about a screen) are separate places on the board. */
const FAR = 1500;
/** Room around the content: clear of the bars above and below, and less at the sides of a phone. */
const MARGIN = 96;

/** Splits at every empty stretch wider than FAR, across and then down, until none is left. */
function places(boxes: Bounds[]): Bounds[][] {
  for (const axis of [0, 1] as const) {
    const parts: Bounds[][] = [];
    let end = -Infinity;
    for (const b of [...boxes].sort((p, q) => p[axis] - q[axis])) {
      if (b[axis] - end > FAR) parts.push([]);
      parts[parts.length - 1].push(b);
      end = Math.max(end, b[axis + 2]);
    }
    if (parts.length > 1) return parts.flatMap(places);
  }
  return [boxes];
}

const least = (boxes: Bounds[], side: 0 | 1) => boxes.reduce((m, b) => Math.min(m, b[side]), Infinity);
const most = (boxes: Bounds[], side: 2 | 3) => boxes.reduce((m, b) => Math.max(m, b[side]), -Infinity);

/** The one nearest the upper-left corner of them all. */
function nearest<T>(items: T[], corner: (item: T) => readonly [number, number]): T {
  const corners = items.map(corner);
  const x = corners.reduce((m, c) => Math.min(m, c[0]), Infinity);
  const y = corners.reduce((m, c) => Math.min(m, c[1]), Infinity);
  let best = 0;
  corners.forEach((c, i) => {
    if (c[0] - x + c[1] - y < corners[best][0] - x + corners[best][1] - y) best = i;
  });
  return items[best];
}

/**
 * The view a board opens at: the beginning of what is on it, always at 100%. What fits on the
 * screen is centred; more than that starts from its upper left. A few things far away from the rest
 * don't count. `left` is the width a panel covers. Null when there is nothing to show.
 */
export function startView(content: Bounds[], screen: { width: number; height: number; left?: number }): CanvasView | null {
  const boxes = content.filter((b) => b.every(Number.isFinite));
  if (!boxes.length) return null;
  const all = places(boxes);
  const biggest = all.reduce((m, p) => Math.max(m, p.length), 0);
  const start = nearest(all.filter((p) => p.length >= biggest / 4), (p) => [least(p, 0), least(p, 1)]);
  // The corner itself can be empty (a diagonal of notes): then it starts at the first thing instead.
  const first = nearest(start, (b) => [b[0], b[1]]);

  const along = (axis: 0 | 1, size: number, margin: number) => {
    const from = least(start, axis);
    const to = most(start, axis === 0 ? 2 : 3);
    const room = size - 2 * margin;
    if (to - from <= room) return size / 2 - (from + to) / 2;
    return margin - (first[axis] - from > room / 2 ? first[axis] : from);
  };
  const left = screen.left ?? 0;
  const width = screen.width - left;
  return { scrollX: left + along(0, width, Math.min(MARGIN, width * 0.06)), scrollY: along(1, screen.height, MARGIN), zoom: 1 };
}
