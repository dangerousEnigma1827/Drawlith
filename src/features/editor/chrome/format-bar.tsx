"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { huesOf, useBoardPalette } from "../palette";
import type { Mark, MarkKey } from "../runs";
import { formatSelection, selection } from "../text-format";
import { MOD } from "./keys";

export const MARKS: { key: "b" | "i" | "u" | "s"; name: string; shortcut: string; face: ReactNode }[] = [
  { key: "b", name: "Bold", shortcut: "B", face: <b className="font-bold">B</b> },
  { key: "i", name: "Italic", shortcut: "I", face: <i className="font-serif text-[17px]">I</i> },
  { key: "u", name: "Underline", shortcut: "U", face: <u className="underline-offset-2">U</u> },
  { key: "s", name: "Strikethrough", shortcut: "Shift+X", face: <s>S</s> },
];
const INKS: [string, string][] = [["#e03131", "Red"], ["#e8590c", "Orange"], ["#2f9e44", "Green"], ["#1971c2", "Blue"], ["#7048e8", "Violet"]];
const BANDS: [string, string][] = [["#ffec99", "Yellow"], ["#b2f2bb", "Green"], ["#a5d8ff", "Blue"]];

/** Formatting for the words selected in a text being written. It never takes the caret away. */
export function FormatBar() {
  const at = useSyncExternalStore(selection.subscribe, selection.get, () => null);
  const palette = useBoardPalette();
  // The board's own colours, once it has a palette other than Drawlith's.
  const own = (names: [string, string][], shade: number) => (palette ? names.map(([, name]): [string, string] => [huesOf(palette).find((h) => h.name === name)!.shades[shade], name]) : names);
  if (!at) return null;
  const { rect, marks } = at;
  const width = Math.min(410, window.innerWidth - 16);
  const above = rect.top > 120;
  const button = (key: MarkKey, value: Mark[MarkKey], what: string, face: ReactNode, shortcut?: string) => {
    const on = marks[key] === value;
    // Colours have no "none" beside them: the one in use takes itself away.
    const name = on && (key === "c" || key === "h") ? `Remove ${what.toLowerCase()}` : what;
    return (
    <button
      key={`${key}${value}`}
      type="button"
      tabIndex={-1}
      title={shortcut ? `${name} (${MOD}${shortcut})` : name}
      aria-label={name}
      aria-pressed={on}
      onClick={() => formatSelection(key, value)}
      className={`grid h-9 shrink-0 place-items-center rounded-[8px] text-[15px] ${key === "c" || key === "h" ? "w-7" : "w-9"} ${on ? "bg-cobalt text-on-cobalt" : "hover:bg-inst-2"}`}
    >
      {face}
    </button>
    );
  };
  const rule = <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-inst-rule" />;
  return (
    <div
      role="toolbar"
      aria-label="Format the selected words"
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      style={{ left: Math.max(8, Math.min(window.innerWidth - width - 8, rect.left + rect.width / 2 - width / 2)), top: above ? rect.top - 58 : Math.min(window.innerHeight - 120, rect.bottom + 12) }}
      className="rise pointer-events-auto fixed z-40 flex max-w-[calc(100vw-16px)] items-center overflow-x-auto rounded-[12px] [scrollbar-width:none] bg-inst p-1 text-on-inst shadow-inst"
    >
      {MARKS.map((m) => button(m.key, true, m.name, m.face, m.shortcut))}
      {rule}
      {own(INKS, 2).map(([c, name]) => button("c", c, `${name} letters`, <span className="size-4 rounded-full shadow-[0_0_0_1.5px_rgb(255_255_255/0.85)]" style={{ background: c }} />))}
      {rule}
      {own(BANDS, 1).map(([c, name]) => button("h", c, `${name} highlight`, <span className="size-4 rounded-[4px]" style={{ background: c }} />))}
    </div>
  );
}
