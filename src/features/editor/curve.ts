/**
 * Text along an arc. `bend` runs from -100 (a full circle, hanging) through 0 (straight) to 100 (a
 * full circle, standing). Everything is in the text's own box, which is sized to hold the arc.
 */
export interface Arc {
  w: number;
  h: number;
  /** Where the middle of a letter's baseline goes, and how far it leans, for a place along a line. */
  at(row: number, along: number): { x: number; y: number; turn: number };
}

export function arc(widths: readonly number[], size: number, line: number, bend: number): Arc {
  const up = bend > 0;
  const n = widths.length;
  const [asc, desc] = [size * 0.95, size * 0.3];
  const longest = Math.max(1, ...widths);
  // A little less than a full turn, so the ends don't touch.
  const sweep = (Math.min(100, Math.abs(bend)) / 100) * Math.PI * 1.9;
  const base = Math.max(longest / sweep, up ? desc + 1 : asc + 1);
  const radius = (row: number) => base + (up ? n - 1 - row : row) * line;
  const inner = base - (up ? desc : asc);
  const outer = base + (n - 1) * line + (up ? asc : desc);
  const half = Math.min(Math.PI, Math.max(...widths.map((w, i) => w / radius(i))) / 2);
  const w = half >= Math.PI / 2 ? 2 * outer : 2 * outer * Math.sin(half);
  const h = outer - Math.min(inner * Math.cos(half), outer * Math.cos(half));
  return {
    w,
    h,
    at(row, along) {
      const r = radius(row);
      const a = (along - widths[row] / 2) / r;
      return { x: w / 2 + r * Math.sin(a), y: up ? outer - r * Math.cos(a) : h - outer + r * Math.cos(a), turn: up ? a : -a };
    },
  };
}
