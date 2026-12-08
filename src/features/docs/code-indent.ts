/** Indentation inside a code block, worked out on its plain text (offsets are into that text). */

const FOUR = new Set(["python", "c", "cpp", "csharp", "java", "rust", "go", "kotlin", "swift", "php", "sql"]);

/**
 * One indent step: a tab if the code is indented with tabs, otherwise the language's habit.
 * Fixed rather than guessed from the spaces present, so Tab and Shift+Tab always undo each other.
 */
export function indentUnit(text: string, language: string | null): string {
  if (/^\t/m.test(text)) return "\t";
  return " ".repeat(language && FOUR.has(language) ? 4 : 2);
}

/** Where each line touched by the selection starts. A selection ending at a line's very start leaves that line alone. */
export function touchedLines(text: string, from: number, to: number): number[] {
  const end = to > from && text[to - 1] === "\n" ? to - 1 : to;
  const starts: number[] = [];
  let start = text.lastIndexOf("\n", from - 1) + 1;
  while (start <= end) {
    starts.push(start);
    const nl = text.indexOf("\n", start);
    if (nl === -1 || nl >= end) break;
    start = nl + 1;
  }
  return starts;
}

/** How much leading indent Shift+Tab takes off a line: one tab, or up to one unit of spaces. */
export function outdentAt(text: string, lineStart: number, unit: string): number {
  if (text[lineStart] === "\t") return 1;
  let n = 0;
  while (n < (unit === "\t" ? 4 : unit.length) && text[lineStart + n] === " ") n++;
  return n;
}

const OPEN = "{[(";
const CLOSE = "}])";

/**
 * What Enter inserts at `at`: a newline carrying the line's indent, one level deeper after an
 * opening bracket or a colon; between a bracket pair, the closer drops to its own line.
 * `cursor` is where the caret goes, counted within `insert`.
 */
export function enterInsert(text: string, at: number, unit: string): { insert: string; cursor: number } {
  const lineStart = text.lastIndexOf("\n", at - 1) + 1;
  const before = text.slice(lineStart, at);
  const indent = /^[ \t]*/.exec(before)![0];
  const last = before.trimEnd().at(-1);
  const opens = last !== undefined && OPEN.includes(last);
  const deeper = opens || last === ":";
  if (opens && CLOSE[OPEN.indexOf(last)] === text[at]) {
    const inner = `\n${indent}${unit}`;
    return { insert: `${inner}\n${indent}`, cursor: inner.length };
  }
  const insert = `\n${indent}${deeper ? unit : ""}`;
  return { insert, cursor: insert.length };
}
