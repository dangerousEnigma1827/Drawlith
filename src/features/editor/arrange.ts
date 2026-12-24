/** Exact spacing and Tidy up, worked out on plain boxes. geometry.ts turns a selection into boxes and moves them. */
export interface Box {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Axis = "x" | "y";
export type Move = { id: string; dx: number; dy: number };

/** The gap Tidy up uses when the items give no hint of one. */
const DEFAULT_GAP = 24;

/** Items side by side, read as rows from the top; each row from the left. */
export function rowsOf(boxes: readonly Box[]): Box[][] {
  const rows: { top: number; bottom: number; items: Box[] }[] = [];
  for (const b of [...boxes].sort((a, c) => a.y + a.h / 2 - (c.y + c.h / 2) || a.x - c.x)) {
    const row = rows.at(-1);
    const shared = row ? Math.min(row.bottom, b.y + b.h) - Math.max(row.top, b.y) : 0;
    // In the row when at least half of the lower of the two is level with it.
    if (row && shared >= Math.min(row.bottom - row.top, b.h) / 2) row.items.push(b);
    else rows.push({ top: b.y, bottom: b.y + b.h, items: [b] });
  }
  return rows.map((r) => r.items.sort((a, b) => a.x - b.x));
}

const top = (row: readonly Box[]) => Math.min(...row.map((b) => b.y));
const bottom = (row: readonly Box[]) => Math.max(...row.map((b) => b.y + b.h));

/** Every gap along an axis: between neighbours in a row, or between one row and the next. */
function gapsOf(rows: readonly Box[][], axis: Axis) {
  if (axis === "x") return rows.flatMap((r) => r.slice(1).map((b, i) => b.x - (r[i].x + r[i].w)));
  return rows.slice(1).map((r, i) => top(r) - bottom(rows[i]));
}

/** The gap along an axis: a number, null when the gaps differ, undefined when there is none to set. */
export function gapOf(boxes: readonly Box[], axis: Axis): number | null | undefined {
  const gaps = gapsOf(rowsOf(boxes), axis);
  if (!gaps.length) return undefined;
  return gaps.every((g) => Math.abs(g - gaps[0]) < 0.5) ? gaps[0] : null;
}

const moves = (from: readonly Box[], to: ReadonlyMap<string, { x: number; y: number }>): Move[] =>
  from.flatMap((b) => {
    const p = to.get(b.id);
    return p && (Math.abs(p.x - b.x) > 0.01 || Math.abs(p.y - b.y) > 0.01) ? [{ id: b.id, dx: p.x - b.x, dy: p.y - b.y }] : [];
  });

/** Where the columns start, when the rows line up in columns. */
function columnsOf(rows: readonly Box[][]) {
  if (rows.length < 2) return null;
  const n = Math.max(...rows.map((r) => r.length));
  const cols = Array.from({ length: n }, (_, i) => rows.flatMap((r) => (r[i] ? [r[i]] : [])));
  return cols.every((c) => c.every((b) => Math.abs(b.x - c[0].x) < 1)) ? cols : null;
}

/** Sets every gap along an axis to `gap`. The first item stays; items keep their place on the other axis. */
export function spaceOut(boxes: readonly Box[], axis: Axis, gap: number): Move[] {
  const rows = rowsOf(boxes);
  const to = new Map<string, { x: number; y: number }>();
  if (axis === "x") {
    const cols = columnsOf(rows);
    if (cols) {
      let x = cols[0][0].x;
      for (const c of cols) {
        for (const b of c) to.set(b.id, { x, y: b.y });
        x += Math.max(...c.map((b) => b.w)) + gap;
      }
    } else
      for (const r of rows) {
        let x = r[0].x;
        for (const b of r) {
          to.set(b.id, { x, y: b.y });
          x += b.w + gap;
        }
      }
  } else {
    let y = top(rows[0]);
    for (const r of rows) {
      const shift = y - top(r);
      for (const b of r) to.set(b.id, { x: b.x, y: b.y + shift });
      y = bottom(r) + shift + gap;
    }
  }
  return moves(boxes, to);
}

function usual(gaps: number[]) {
  const real = gaps.filter((g) => g > 0).sort((a, b) => a - b);
  return real.length ? Math.round(real[Math.floor((real.length - 1) / 2)]) : DEFAULT_GAP;
}

/**
 * Lines items up in the rows and columns they roughly form, with the gap they mostly have, keeping
 * their reading order. One row lines up on its middle, one column on its left edge.
 */
export function tidyUp(boxes: readonly Box[]): Move[] {
  const rows = rowsOf(boxes);
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const gapX = usual(gapsOf(rows, "x"));
  const gapY = usual(gapsOf(rows, "y"));
  const widths = Array.from({ length: Math.max(...rows.map((r) => r.length)) }, (_, i) => Math.max(...rows.map((r) => r[i]?.w ?? 0)));
  const to = new Map<string, { x: number; y: number }>();
  let y = y0;
  for (const r of rows) {
    const h = Math.max(...r.map((b) => b.h));
    let x = x0;
    r.forEach((b, i) => {
      to.set(b.id, { x, y: rows.length === 1 ? y + (h - b.h) / 2 : y });
      x += widths[i] + gapX;
    });
    y += h + gapY;
  }
  return moves(boxes, to);
}
