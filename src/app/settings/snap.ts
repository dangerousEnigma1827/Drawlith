/** What the drag-it-yourself preview in Settings does: the engine's snapping, for one box beside another. */
export type Box = { x: number; y: number; w: number; h: number };
/** How near an edge or a middle has to come, as in the engine. */
const REACH = 8;

/** Where one axis lands: on the other box's edges and middle first, then on the grid. */
function axis(at: number, size: number, other: number, otherSize: number, grid: number | null, objects: boolean) {
  let best: { by: number; line: number } | null = null;
  if (objects)
    for (const line of [other, other + otherSize / 2, other + otherSize])
      for (const own of [at, at + size / 2, at + size]) {
        const by = line - own;
        if (Math.abs(by) <= REACH && (!best || Math.abs(by) < Math.abs(best.by))) best = { by, line };
      }
  if (best) return { at: at + best.by, line: best.line };
  return { at: grid ? Math.round(at / grid) * grid : at, line: null };
}

/** The box where it lands, and the lines it lined up with. */
export function snapped(box: Box, other: Box, { grid, objects }: { grid: number | null; objects: boolean }) {
  const x = axis(box.x, box.w, other.x, other.w, grid, objects);
  const y = axis(box.y, box.h, other.y, other.h, grid, objects);
  return { x: x.at, y: y.at, lineX: x.line, lineY: y.line };
}

/** The section being read: the last whose top has passed `line`, or the last of all at the end of the page. */
export function sectionAt(tops: readonly number[], line: number, atEnd: boolean) {
  return atEnd ? tops.length - 1 : Math.max(0, tops.findLastIndex((t) => t <= line));
}
