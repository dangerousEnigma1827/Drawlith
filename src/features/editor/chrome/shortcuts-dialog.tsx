import { Dialog } from "@/ui/dialog";
import { ALT, MOD, SHIFT } from "./keys";

const GROUPS: [string, [string, string][]][] = [
  [
    "Tools",
    [
      ["Select", "V"],
      ["Pan", "H, or hold Space"],
      ["Rectangle, diamond, ellipse", "R  D  O"],
      ["Arrow, line", "A  L"],
      ["Draw", "P"],
      ["Text", "T, or double-click"],
      ["Sticky note", "N"],
      ["Frame", "F"],
      ["Image", "9"],
      ["Eraser", "E"],
      ["Laser pointer", "K"],
      ["Keep tool after drawing", "Q"],
    ],
  ],
  [
    "Editing",
    [
      ["Undo, redo", `${MOD}Z  ${MOD}${SHIFT}Z`],
      ["Duplicate", `${MOD}D`],
      ["Group, ungroup", `${MOD}G  ${MOD}${SHIFT}G`],
      ["Copy style, paste style", `${MOD}${ALT}C  ${MOD}${ALT}V`],
      ["Bring forward, send backward", `${MOD}]  ${MOD}[`],
      ["Lock in place", `${MOD}${SHIFT}L`],
      ["Add link", `${MOD}K`],
      ["Delete", "Del"],
    ],
  ],
  [
    "View",
    [
      ["Zoom in, out", `${MOD}+  ${MOD}−`],
      ["Zoom to 100%", `${SHIFT}0`],
      ["Fit everything", `${SHIFT}1`],
      ["Fit selection", `${SHIFT}2`],
      ["Show grid", `${MOD}'`],
      ["Snap to objects", `${ALT}S`],
    ],
  ],
  [
    "Drawlith",
    [
      ["Command palette", `${MOD}/`],
      ["Find on board", `${MOD}F`],
      ["Export", `${MOD}${SHIFT}E`],
      ["Open a file", `${MOD}O`],
      ["Show or hide the side panel", `${MOD}.`],
      ["This list", "?"],
    ],
  ],
];

export function ShortcutsDialog({ onClose }: { onClose(): void }) {
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose} wide>
      <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
        {GROUPS.map(([group, rows]) => (
          <section key={group}>
            <h3 className="mb-1 text-[12px] font-medium text-muted">{group}</h3>
            <dl>
              {rows.map(([what, keys]) => (
                <div key={what} className="flex items-baseline justify-between gap-4 border-b border-rule/70 py-1.5 text-[13px] last:border-0">
                  <dt>{what}</dt>
                  <dd className="text-right font-medium whitespace-pre text-muted">{keys}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
