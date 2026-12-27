/**
 * Formatting for part of a text: ranges over its original words (before wrapping), kept beside the
 * plain text, so everything that reads the text keeps working. Bold and italic are drawn from the same
 * letters at the same widths, so wrapping, the caret and box sizes never depend on them.
 */
export interface Mark {
  b?: true;
  i?: true;
  u?: true;
  s?: true;
  /** Colour of the letters, and of the band behind them. */
  c?: string;
  h?: string;
}
export type Run = { from: number; to: number; mark: Mark };
export type MarkKey = keyof Mark;

/** The band behind letters and the lines through them: top and height from the baseline, in font sizes. */
export const BARS = { h: [-0.95, 1.2], u: [0.12, 0.06], s: [-0.3, 0.06] } as const;

const same = (a: Mark, b: Mark) => (["b", "i", "u", "s", "c", "h"] as const).every((k) => a[k] === b[k]);

/** In order, without empty ones, and joined where neighbours look the same. */
function tidy(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs.filter((r) => r.to > r.from && Object.values(r.mark).some(Boolean)).sort((a, b) => a.from - b.from)) {
    const last = out.at(-1);
    if (last && last.to === r.from && same(last.mark, r.mark)) last.to = r.to;
    else out.push({ ...r });
  }
  return out;
}

/** The stretch from..to cut into pieces of one look each. */
export function pieces(runs: readonly Run[], from: number, to: number): Run[] {
  const out: Run[] = [];
  let at = from;
  for (const r of runs) {
    if (r.to <= at || r.from >= to) continue;
    if (r.from > at) out.push({ from: at, to: r.from, mark: {} });
    const start = Math.max(at, r.from);
    at = Math.min(to, r.to);
    out.push({ from: start, to: at, mark: r.mark });
  }
  if (at < to) out.push({ from: at, to, mark: {} });
  return out;
}

/** What the whole stretch has for one kind of formatting: undefined for none, null when mixed. */
export function markIn(runs: readonly Run[], from: number, to: number, key: MarkKey) {
  const seen = new Set(pieces(runs, from, to).map((p) => p.mark[key]));
  return seen.size === 1 ? [...seen][0] : seen.size ? null : undefined;
}

export function setMark(runs: readonly Run[], from: number, to: number, key: MarkKey, value: Mark[MarkKey]): Run[] {
  const inside = pieces(runs, from, to).map((p) => {
    const mark = { ...p.mark, [key]: value };
    if (!value) delete mark[key];
    return { ...p, mark };
  });
  return tidy([...clearMarks(runs, from, to), ...inside]);
}

/** The formatting without any in the stretch from..to. */
export function clearMarks(runs: readonly Run[], from: number, to: number): Run[] {
  return tidy(runs.flatMap((r) => [{ ...r, to: Math.min(r.to, from) }, { ...r, from: Math.max(r.from, to) }]));
}

/** The same formatting after the words changed: what you type takes the look of the letter before it. */
export function shiftRuns(runs: readonly Run[], before: string, after: string, caret = after.length): Run[] {
  if (!runs.length || before === after) return [...runs];
  // Where a repeated letter leaves the place in doubt, the caret says where the typing ended.
  const most = Math.min(before.length, after.length);
  let tail = 0;
  while (tail < most && tail < after.length - caret && before.at(-1 - tail) === after.at(-1 - tail)) tail++;
  let head = 0;
  while (head < most - tail && before[head] === after[head]) head++;
  while (tail < most - head && before.at(-1 - tail) === after.at(-1 - tail)) tail++;
  const [cut, grow] = [before.length - tail, after.length - before.length];
  const move = (p: number, end: boolean) => (p < head || (p === head && !end) ? p : p >= cut ? p + grow : end ? Math.max(head, after.length - tail) : after.length - tail);
  return tidy(runs.map((r) => ({ ...r, from: r.from === head && cut === head && head > 0 ? r.from + grow : move(r.from, false), to: move(r.to, true) })));
}

/** Where each line of the wrapped text starts in the original, or null if they don't belong together. */
export function lineStarts(original: string, wrapped: string): number[] | null {
  const out: number[] = [];
  let at = 0;
  for (const [i, line] of wrapped.split("\n").entries()) {
    if (i) {
      // A wrap drops the spaces at the end of a line; a line break of your own is one character.
      let next = at;
      while (original[next] === " " || original[next] === "\t") next++;
      if (original[next] === "\n") at = next + 1;
      else if (!original.startsWith(line, at)) at = next;
    }
    if (!original.startsWith(line, at)) return null;
    out.push(at);
    at += line.length;
  }
  return out;
}
