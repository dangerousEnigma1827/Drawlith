// Small changes to the engine, in both builds. Idempotent; fails loudly if a new engine version
// moved the code.
// 1. It pads text inside shapes by a fixed 5px, which crowds labels, notes and text boxes: 12px.
// 2. When it draws an element for the screen, it tags the drawing context with the element and the
//    theme (see src/features/editor/dark-canvas.ts), and no longer pre-inverts images for dark mode,
//    because Drawlith draws dark mode without the engine's invert filter.
// 3. It selects the whole text whenever text editing starts. Now only a blank text (a new note's
//    placeholder space) is selected, so typing replaces it; anything else opens with a caret, which
//    a double-click places where it landed (see src/features/editor/text-caret.ts).
import { readFileSync, writeFileSync } from "node:fs";

const PADDING = 12;
const dist = "node_modules/@excalidraw/excalidraw/dist";
const prod = `${dist}/prod/chunk-K2UTITRG.js`;
const dev = `${dist}/dev/chunk-4FTI6OG3.js`;
const TAG_PROD = 'a.drawlith={element:e,map:t,dark:o.theme==="dark"},ni(e,m,a,r,o)';
const TAG_DEV = '  context.drawlith = { element, map: elementsMap, dark: appState.theme === "dark" };';
const SELECT_PROD = "d.value.trim()||d.select(),k();";
const SELECT_DEV = "  if (!editable.value.trim()) {\n    editable.select();";
const edits = [
  [prod, /,Se=\d+,Vs=\.7,/, `,Se=${PADDING},Vs=.7,`],
  [dev, /var BOUND_TEXT_PADDING = \d+;/, `var BOUND_TEXT_PADDING = ${PADDING};`],
  [prod, ["A1(e,r,o)&&(a.filter=Ia),ni(e,m,a,r,o)", TAG_PROD], TAG_PROD],
  [dev, ["  if (shouldResetImageFilter(element, renderConfig, appState)) {\n    context.filter = IMAGE_INVERT_FILTER;\n  }", TAG_DEV], TAG_DEV],
  [`${dist}/prod/index.js`, ["s&&d.select(),k();", SELECT_PROD], SELECT_PROD],
  [`${dist}/dev/index.js`, ["  if (autoSelect) {\n    editable.select();", SELECT_DEV], SELECT_DEV],
];
for (const [file, pattern, replacement] of edits) {
  const src = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  let out;
  if (Array.isArray(pattern)) {
    const [original, patched] = pattern;
    out = src.includes(patched) ? src : src.includes(original) ? src.replace(original, replacement) : null;
  } else out = pattern.test(src) ? src.replace(pattern, replacement) : null;
  if (out === null) throw new Error(`patch-excalidraw: ${pattern} not found in ${file}; update this script for the new engine version`);
  writeFileSync(file, out);
}
console.log(`Excalidraw patched: text padding ${PADDING}px, screen drawing tagged for dark mode, text opens with a caret`);
