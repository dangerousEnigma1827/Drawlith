import { ACTIONS, type Action, type ShortcutGroup } from "./actions";
import { ALT, MOD, SHIFT } from "./keys";
import { nameOf, TOOLS, type Tool } from "./tools";

/** What it does, the keys that do it, and a note shown after them. */
export type Row = [what: string, combos: string[], note?: string];
export type Group = [name: string, rows: Row[]];

/** Everything with a key in the group, so an action or tool given one is in the list by itself. */
const of = (group: ShortcutGroup): Row[] =>
  (Object.values(ACTIONS) as Action[]).flatMap((a) => (a.group === group && a.shortcut ? [[a.help ?? a.label.replace(/…$/, ""), [a.shortcut, ...(a.also ?? [])], a.note] as Row] : []));

const TOOL_NOTES: Partial<Record<keyof typeof TOOLS, string>> = { hand: "or hold Space", text: "or double-click the board" };

const WRITING: Row[] = [
  ["Bold, italic or underline selected words", [`${MOD}B`, `${MOD}I`, `${MOD}U`], "while writing"],
  ["Strike through selected words", [`${MOD}${SHIFT}X`], "while writing"],
];
const PAGES: Row[] = [
  ["Pages of this board", [ACTIONS.pages.shortcut!]],
  ["Previous or next page", [`${MOD}${ALT}↑`, `${MOD}${ALT}↓`]],
];

/** The keys of a board. */
export const BOARD_KEYS: Group[] = [
  [
    "Tools",
    [
      ...(Object.entries(TOOLS) as [keyof typeof TOOLS, Tool][]).flatMap(([id, t]) => (t.key ? [[nameOf(t), [t.key], TOOL_NOTES[id]] as Row] : [])),
      ...of("Tools"),
      ["Write in the selected note or text box", ["Enter", "F2"], "Escape keeps it selected"],
      ["Finish an arrow or line drawn point by point", ["Enter"], "or click a shape, or double-click"],
      ["Keep a shape in your favourites, or let it go", ["F"], "with the shape in focus in the shape picker"],
    ],
  ],
  ["Editing", [...of("Editing"), ...WRITING]],
  ["Arranging", [...of("Arranging"), ["Move the selected layer up or down", [`${ALT}↑`, `${ALT}↓`], "in the layers list"]]],
  ["View", of("View")],
  ["Layout", [...of("Layout"), ["Leave Zen mode", ["Esc"], "with nothing selected"]]],
  [
    "Drawlith",
    [
      ...of("Drawlith").filter(([what]) => what !== ACTIONS.pages.help),
      ...PAGES,
      ["Next or previous match", ["Enter", `${SHIFT}Enter`], "while finding"],
      ["Replace this one, or all", ["Enter", `${MOD}Enter`], "in “Replace with”"],
    ],
  ],
  [
    "Presenting",
    [
      ["Next frame", ["→", "Space", "PageDown"]],
      ["Previous frame", ["←", "PageUp"]],
      ["First or last frame", ["Home", "End"]],
      ["Stop presenting", ["Esc"]],
    ],
  ],
  [
    "All boards",
    [
      ["New board", ["N"]],
      ["Search your boards", ["/"]],
      ["Rename", ["F2"]],
      ["Select everything", [`${MOD}A`]],
      ["Move to trash", ["Del"]],
    ],
  ],
];

/** The keys of a document. The text ones come with the text editor. */
export const DOC_KEYS: Group[] = [
  [
    "Text",
    [
      ["Bold, italic or underline", [`${MOD}B`, `${MOD}I`, `${MOD}U`]],
      ["Strike through", [`${MOD}${SHIFT}S`]],
      ["Code", [`${MOD}E`]],
      ["Highlight", [`${MOD}${SHIFT}H`]],
      ["Undo", [ACTIONS.undo.shortcut!]],
      ["Redo", [ACTIONS.redo.shortcut!]],
    ],
  ],
  [
    "Blocks",
    [
      ["Add a block", ["/"], "at the start of a word"],
      ["Heading 1, 2 or 3", [`${MOD}${ALT}1`, `${MOD}${ALT}2`, `${MOD}${ALT}3`]],
      ["Plain text", [`${MOD}${ALT}0`]],
      ["Numbered list", [`${MOD}${SHIFT}7`]],
      ["Bulleted list", [`${MOD}${SHIFT}8`]],
      ["Checklist", [`${MOD}${SHIFT}9`]],
      ["Quote", [`${MOD}${SHIFT}B`]],
      ["Code block", [`${MOD}${ALT}C`]],
      ["New line in the same block", [`${SHIFT}Enter`]],
    ],
  ],
  [
    "Document",
    [
      ["Find and replace", [ACTIONS.find.shortcut!, ACTIONS.replace.shortcut!]],
      ["Next or previous match", ["Enter", `${SHIFT}Enter`], "while finding"],
      ["Replace this one, or all", ["Enter", `${MOD}Enter`], "in “Replace with”"],
      ["Rename this page", ["F2"]],
      ["Export as HTML", [ACTIONS.export.shortcut!]],
      ...PAGES,
      ["This list", [`${MOD}/`, "?"], "? when you are not writing"],
    ],
  ],
];
