import type { IconName } from "@/ui/icons";

/** Every tool. The toolbar, command search, the shortcut list and the hints all read this. */
/** `label` is what fits under an icon; `name` is said in full where there is room, if it differs. `also` are other words for it. */
export type Tool = { type: string; icon: IconName; label: string; name?: string; key: string; hint: string; also?: string };

export const TOOLS = {
  selection: { type: "selection", icon: "select", label: "Select", key: "V", hint: "Click to select, drag to move. Drag on empty space to select an area." },
  hand: { type: "hand", icon: "hand", label: "Hand", key: "H", also: "pan move", hint: "Drag to move around the board. Holding Space does the same." },
  rectangle: { type: "rectangle", icon: "rectangle", label: "Rectangle", key: "R", hint: "Drag to draw. Hold Shift for a square." },
  diamond: { type: "diamond", icon: "diamond", label: "Diamond", key: "D", hint: "Drag to draw a decision or a milestone." },
  ellipse: { type: "ellipse", icon: "ellipse", label: "Ellipse", key: "O", hint: "Drag to draw. Hold Shift for a circle." },
  arrow: { type: "arrow", icon: "arrow", label: "Arrow", key: "A", hint: "Drag between shapes to connect them; it follows when they move. Hold Shift for exact angles." },
  line: { type: "line", icon: "line", label: "Line", key: "L", hint: "Drag to draw a line. Click point by point for a path. Hold Shift for exact angles." },
  freedraw: { type: "freedraw", icon: "draw", label: "Draw", key: "P", hint: "Draw freehand. A pen's pressure is kept." },
  highlighter: { type: "highlighter", icon: "highlighter", label: "Highlighter", key: "G", hint: "A translucent marker for picking out text and parts of a diagram. Freehand or straight." },
  text: { type: "text", icon: "text", label: "Text", key: "T", hint: "Click anywhere to type. Double-click a shape to write in its middle." },
  textbox: { type: "textbox", icon: "textbox", label: "Text box", key: "B", hint: "A box to write in. It grows as you type; drag its sides for width." },
  richtext: { type: "richtext", icon: "docPage", label: "Rich text", key: "M", hint: "A block of formatted writing: headings, lists, checklists, code. Width is yours; it grows as you write." },
  code: { type: "code", icon: "code", label: "Code block", key: "", hint: "A code block: syntax highlighting, indentation kept, a language of your choice." },
  sticky: { type: "sticky", icon: "note", label: "Note", name: "Sticky note", key: "N", hint: "A sticky note in the middle of your view, ready to type on. Double-click a note to edit it." },
  frame: { type: "frame", icon: "frame", label: "Frame", key: "F", hint: "Draw a named area or pick a ready size. Frames are the slides when you present and the pages of a PDF." },
  image: { type: "image", icon: "image", label: "Image", key: "9", also: "insert picture photo", hint: "Insert a picture from your device. You can also paste or drop one." },
  eraser: { type: "eraser", icon: "eraser", label: "Eraser", key: "E", hint: "Drag across anything to erase it." },
  laser: { type: "laser", icon: "laser", label: "Laser", name: "Laser pointer", key: "K", hint: "Point at things while others watch. The trail fades." },
} satisfies Record<string, Tool>;

export const nameOf = (t: Tool) => t.name ?? t.label;
