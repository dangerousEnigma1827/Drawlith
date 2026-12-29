"use client";

import { useState } from "react";
import { Keys } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Icon } from "@/ui/icons";
import { ALT, MOD, SHIFT } from "./keys";

/** [what it does, key combos, a note shown after the keys] */
type Row = [string, string[], string?];

const GROUPS: [string, Row[]][] = [
  [
    "Tools",
    [
      ["Select", ["V"]],
      ["Hand: move around the board", ["H"], "or hold Space"],
      ["Rectangle", ["R"]],
      ["Diamond", ["D"]],
      ["Ellipse", ["O"]],
      ["Arrow", ["A"]],
      ["Line", ["L"]],
      ["Draw", ["P"]],
      ["Highlighter", ["G"]],
      ["Text", ["T"], "or double-click the board"],
      ["Sticky note", ["N"]],
      ["Text box", ["B"]],
      ["Write in the selected note or text box", ["Enter", "F2"], "Escape keeps it selected"],
      ["Finish an arrow or line drawn point by point", ["Enter"], "or click a shape, or double-click"],
      ["Rich text block", ["M"]],
      ["Frame", ["F"]],
      ["Image", ["9"]],
      ["Eraser", ["E"]],
      ["Laser pointer", ["K"]],
      ["Keep the tool after drawing", ["Q"]],
    ],
  ],
  [
    "Editing",
    [
      ["Undo", [`${MOD}Z`]],
      ["Redo", [`${MOD}${SHIFT}Z`]],
      ["Select everything", [`${MOD}A`]],
      ["Duplicate", [`${MOD}D`]],
      ["Bold, italic or underline selected words", [`${MOD}B`, `${MOD}I`, `${MOD}U`], "while writing"],
      ["Strike through selected words", [`${MOD}${SHIFT}X`], "while writing"],
      ["Find and replace", [`${MOD}H`]],
      ["Copy style", [`${MOD}${ALT}C`]],
      ["Paste style", [`${MOD}${ALT}V`]],
      ["Add a link", [`${MOD}K`]],
      ["Lock or unlock in place", [`${MOD}${SHIFT}L`]],
      ["Delete", ["Del"]],
    ],
  ],
  [
    "Arranging",
    [
      ["Group", [`${MOD}G`]],
      ["Ungroup", [`${MOD}${SHIFT}G`]],
      ["Bring forward", [`${MOD}]`]],
      ["Send backward", [`${MOD}[`]],
      ["Bring to front", [`${MOD}${SHIFT}]`]],
      ["Send to back", [`${MOD}${SHIFT}[`]],
      ["Space evenly across", [`${ALT}H`]],
      ["Space evenly down", [`${ALT}V`]],
      ["Flip horizontally", [`${SHIFT}H`]],
      ["Flip vertically", [`${SHIFT}V`]],
    ],
  ],
  [
    "View",
    [
      ["Zoom in", [`${MOD}+`]],
      ["Zoom out", [`${MOD}-`]],
      ["Zoom to 100%", [`${SHIFT}0`]],
      ["Fit everything", [`${SHIFT}1`]],
      ["Fit the selection", [`${SHIFT}2`]],
      ["Show or hide the grid", [`${MOD}'`]],
      ["Snap to objects", [`${ALT}S`]],
    ],
  ],
  [
    "Layout",
    [
      ["Zen mode: only the board", [`${MOD}\\`, `${ALT}Z`]],
      ["Leave Zen mode", ["Esc"], "with nothing selected"],
      ["Show or hide the left panel", [`${ALT}1`]],
      ["Show or hide the properties panel", [`${ALT}2`]],
      ["Show or hide the toolbar", [`${ALT}3`], "it comes back as it was, with or without labels"],
      ["Collapse or expand the top right bar", [`${ALT}4`]],
      ["Collapse or expand the zoom controls", [`${ALT}5`]],
      ["Keep a shape in your favourites, or let it go", ["F"], "with the shape in focus in the shape picker"],
    ],
  ],
  [
    "Drawlith",
    [
      ["Search commands", [`${MOD}/`]],
      ["Find text on the board", [`${MOD}F`], "Enter for the next match"],
      ["Rename the board, or the page under the pointer in Pages", ["F2"], "or double-click its name"],
      ["Pages of this board", [`${MOD}P`]],
      ["Export", [`${MOD}${SHIFT}E`]],
      ["Copy as a picture (PNG)", [`${SHIFT}${ALT}C`]],
      ["Open a file", [`${MOD}O`]],
      ["This list", ["?"]],
    ],
  ],
];

export function ShortcutsDialog({ onClose }: { onClose(): void }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const groups = GROUPS.map(([name, rows]) => [name, q ? rows.filter(([what, combos, note = ""]) => [what, name, note, ...combos].some((t) => t.toLowerCase().includes(q))) : rows] as const).filter(
    ([, rows]) => rows.length,
  );
  return (
    <Dialog title="Keyboard shortcuts" description="Press ? on the board to open this list again." size="lg" onClose={onClose}>
      <div className="sticky top-0 z-10 -mx-6 bg-paper px-6 pb-3">
        <label className="relative block">
          <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search by name or key, e.g. zoom, ${MOD}D`}
            aria-label="Search shortcuts"
            className="field h-10 w-full rounded-[8px] pr-3 pl-10 text-[15px]"
          />
        </label>
      </div>
      {groups.length === 0 ? (
        <p className="py-10 text-center text-[14px] text-muted">No shortcut matches “{query.trim()}”.</p>
      ) : (
        <div className="space-y-6">
          {groups.map(([group, rows]) => (
            <section key={group} aria-labelledby={`sc-${group}`}>
              <h3 id={`sc-${group}`} className="mb-1 text-[14px] font-semibold">
                {group}
              </h3>
              <dl className="-mx-2">
                {rows.map(([what, combos, note]) => (
                  <div key={what} className="flex min-h-10 items-center gap-4 rounded-[6px] px-2 py-1 hover:bg-paper-2">
                    <dt className="flex-1 text-[14px]">{what}</dt>
                    <dd className="flex shrink-0 items-center gap-2">
                      {combos.map((c) => (
                        <Keys key={c} combo={c} />
                      ))}
                      {note && <span className="text-[13px] text-muted">{note}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      )}
    </Dialog>
  );
}
