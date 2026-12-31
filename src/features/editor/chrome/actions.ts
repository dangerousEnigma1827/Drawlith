import type { IconName } from "@/ui/icons";
import { ALT, isMac, MOD, SHIFT } from "./keys";

/** Where an action stands in the shortcut list. */
export type ShortcutGroup = "Tools" | "Editing" | "Arranging" | "View" | "Layout" | "Drawlith";
export type Action = {
  label: string;
  icon?: IconName;
  shortcut?: string;
  /** Other keys that do the same. */
  also?: string[];
  danger?: boolean;
  /** For those with a shortcut: their place in the list, more words there if the label is not enough, and a note after the keys. */
  group?: ShortcutGroup;
  help?: string;
  note?: string;
};

const defined = <T extends Record<string, Action>>(all: T) => all as { [K in keyof T]: Action };

/**
 * What everything on a board is called, its icon and its keys, in one place: the menus, the panel, the
 * bars, command search and the shortcut list all read this. The engine's own actions have the engine's
 * names, the rest are Drawlith's. Tools are in tools.ts.
 */
export const ACTIONS = defined({
  keepTool: { label: "Keep tool after drawing", icon: "lock", shortcut: "Q", group: "Tools", note: "for this visit; Settings has it for every board" },

  undo: { label: "Undo", icon: "undo", shortcut: `${MOD}Z`, group: "Editing" },
  redo: { label: "Redo", icon: "redo", shortcut: `${MOD}${SHIFT}Z`, group: "Editing" },
  cut: { label: "Cut", shortcut: `${MOD}X`, group: "Editing" },
  copy: { label: "Copy", shortcut: `${MOD}C`, group: "Editing" },
  paste: { label: "Paste", shortcut: `${MOD}V`, group: "Editing" },
  copyAsPng: { label: "Copy as PNG", icon: "image", shortcut: `${SHIFT}${ALT}C`, group: "Editing" },
  selectAll: { label: "Select all", icon: "select", shortcut: `${MOD}A`, group: "Editing" },
  duplicateSelection: { label: "Duplicate", icon: "duplicate", shortcut: `${MOD}D`, group: "Editing" },
  copyStyles: { label: "Copy style", icon: "roller", shortcut: `${MOD}${ALT}C`, group: "Editing" },
  pasteStyles: { label: "Paste style", icon: "palette", shortcut: `${MOD}${ALT}V`, group: "Editing" },
  hyperlink: { label: "Add link…", icon: "link", shortcut: `${MOD}K`, group: "Editing" },
  linkToElement: { label: "Link to another shape…" },
  toggleElementLock: { label: "Lock in place", icon: "lock", shortcut: `${MOD}${SHIFT}L`, group: "Editing", help: "Lock or unlock in place" },
  unlockAllElements: { label: "Unlock everything", icon: "unlock" },
  deleteSelectedElements: { label: "Delete", icon: "trash", shortcut: "Del", danger: true, group: "Editing" },
  addToLibrary: { label: "Add to library", icon: "library" },
  autoResize: { label: "Fit box to text" },
  unbindText: { label: "Separate text from shape" },
  bindText: { label: "Put text in shape" },
  wrapTextInContainer: { label: "Put text in a box" },
  selectAllElementsInFrame: { label: "Select everything in frame" },
  removeAllElementsFromFrame: { label: "Take everything out of frame" },
  wrapSelectionInFrame: { label: "Put in a frame", icon: "frame" },
  cropEditor: { label: "Crop image" },
  toggleLinearEditor: { label: "Edit points" },

  group: { label: "Group", icon: "group", shortcut: `${MOD}G`, group: "Arranging" },
  ungroup: { label: "Ungroup", icon: "ungroup", shortcut: `${MOD}${SHIFT}G`, group: "Arranging" },
  bringForward: { label: "Bring forward", icon: "forward", shortcut: `${MOD}]`, group: "Arranging" },
  sendBackward: { label: "Send backward", icon: "backward", shortcut: `${MOD}[`, group: "Arranging" },
  // The engine has other keys for these two on a Mac.
  bringToFront: { label: "Bring to front", icon: "front", shortcut: `${MOD}${isMac ? ALT : SHIFT}]`, group: "Arranging" },
  sendToBack: { label: "Send to back", icon: "backmost", shortcut: `${MOD}${isMac ? ALT : SHIFT}[`, group: "Arranging" },
  alignLeft: { label: "Align left edges", icon: "alignLeft", shortcut: `${MOD}${SHIFT}←`, group: "Arranging" },
  alignRight: { label: "Align right edges", icon: "alignRight", shortcut: `${MOD}${SHIFT}→`, group: "Arranging" },
  alignTop: { label: "Align top edges", icon: "alignTop", shortcut: `${MOD}${SHIFT}↑`, group: "Arranging" },
  alignBottom: { label: "Align bottom edges", icon: "alignBottom", shortcut: `${MOD}${SHIFT}↓`, group: "Arranging" },
  alignHorizontallyCentered: { label: "Align centres", icon: "alignCenterH" },
  alignVerticallyCentered: { label: "Align middles", icon: "alignCenterV" },
  distributeHorizontally: { label: "Space evenly across", icon: "distributeH", shortcut: `${ALT}H`, group: "Arranging" },
  distributeVertically: { label: "Space evenly down", icon: "distributeV", shortcut: `${ALT}V`, group: "Arranging" },
  flipHorizontal: { label: "Flip horizontally", icon: "flipH", shortcut: `${SHIFT}H`, group: "Arranging" },
  flipVertical: { label: "Flip vertically", icon: "flipV", shortcut: `${SHIFT}V`, group: "Arranging" },

  zoomIn: { label: "Zoom in", icon: "plus", shortcut: `${MOD}+`, group: "View" },
  zoomOut: { label: "Zoom out", icon: "minus", shortcut: `${MOD}−`, group: "View" },
  resetZoom: { label: "Zoom to 100%", icon: "search", shortcut: `${SHIFT}0`, group: "View" },
  zoomToFit: { label: "Fit everything", icon: "fit", shortcut: `${SHIFT}1`, group: "View" },
  zoomToFitSelection: { label: "Fit selection", icon: "select", shortcut: `${SHIFT}2`, group: "View" },
  gridMode: { label: "Show grid", icon: "grid", shortcut: `${MOD}'`, group: "View", help: "Show or hide the grid" },
  snapToGrid: { label: "Snap to grid", icon: "magnet" },
  objectsSnapMode: { label: "Snap to objects", icon: "magnet", shortcut: `${ALT}S`, group: "View" },
  present: { label: "Present frames", icon: "present" },

  zen: { label: "Zen mode", icon: "eye", shortcut: `${MOD}\\`, also: [`${ALT}Z`], group: "Layout", help: "Zen mode: only the board" },
  leftPanel: { label: "Outline and layers", icon: "outline", shortcut: `${ALT}1`, group: "Layout", help: "Show or hide the outline and layers" },
  properties: { label: "Properties panel", icon: "sliders", shortcut: `${ALT}2`, group: "Layout", help: "Show or hide the properties panel" },
  toolbar: { label: "Toolbar", icon: "shapes", shortcut: `${ALT}3`, group: "Layout", help: "Show or hide the toolbar", note: "it comes back as it was, with or without labels" },
  topBar: { label: "Full top right bar", icon: "sidebar", shortcut: `${ALT}4`, group: "Layout", help: "Collapse or expand the top right bar" },
  zoomBar: { label: "Full zoom controls", icon: "fit", shortcut: `${ALT}5`, group: "Layout", help: "Collapse or expand the zoom controls" },
  boardBar: { label: "Full top left bar", icon: "sidebar", shortcut: `${ALT}6`, group: "Layout", help: "Collapse or expand the top left bar" },

  commands: { label: "Search commands", icon: "command", shortcut: `${MOD}/`, also: [`${MOD}${SHIFT}P`], group: "Drawlith" },
  find: { label: "Find on board", icon: "search", shortcut: `${MOD}F`, group: "Drawlith" },
  replace: { label: "Find and replace", icon: "replace", shortcut: `${MOD}H`, group: "Drawlith" },
  pages: { label: "Pages", icon: "pages", shortcut: `${MOD}P`, group: "Drawlith", help: "Pages of this board" },
  rename: { label: "Rename board", icon: "pen", shortcut: "F2", group: "Drawlith", help: "Rename the board, or the page under the pointer in Pages", note: "or double-click its name" },
  open: { label: "Open a file…", icon: "open", shortcut: `${MOD}O`, group: "Drawlith" },
  export: { label: "Export…", icon: "export", shortcut: `${MOD}${SHIFT}E`, group: "Drawlith" },
  history: { label: "Version history", icon: "history" },
  settings: { label: "Settings", icon: "sliders" },
  shortcuts: { label: "Keyboard shortcuts", icon: "keyboard", shortcut: "?", group: "Drawlith", help: "This list" },
});
export type ActionName = keyof typeof ACTIONS;
