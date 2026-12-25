// Small changes to the engine, in both builds. Idempotent; fails loudly if a new engine version
// moved the code.
// 1. It pads text inside shapes by a fixed 5px, which crowds labels, notes and text boxes: 12px.
// 2. When it draws an element for the screen, it tags the drawing context with the element and the
//    theme (see src/features/editor/dark-canvas.ts), and no longer pre-inverts images for dark mode,
//    because Drawlith draws dark mode without the engine's invert filter.
// 3. It selects the whole text whenever text editing starts. Now only a blank text (a new note's
//    placeholder space) is selected, so typing replaces it; anything else opens with a caret, which
//    a double-click places where it landed (see src/features/editor/text-caret.ts).
// 4. It exports the engine's own move and resize helpers as one object, `drawlithEngine`, so exact
//    positions keep arrows, labels and frames attached (see src/features/editor/geometry.ts).
// 5. It leaves elements hidden in Drawlith's Layers list out of the scene's live elements, as it does
//    deleted ones, so they are not drawn, clicked, snapped to or exported (see src/features/editor/layers.ts).
import { readFileSync, writeFileSync } from "node:fs";

const PADDING = 12;
const dist = "node_modules/@excalidraw/excalidraw/dist";
const prod = `${dist}/prod/chunk-K2UTITRG.js`;
const dev = `${dist}/dev/chunk-4FTI6OG3.js`;
const TAG_PROD = 'a.drawlith={element:e,map:t,dark:o.theme==="dark"},ni(e,m,a,r,o)';
const TAG_DEV = '  context.drawlith = { element, map: elementsMap, dark: appState.theme === "dark" };';
const SELECT_PROD = "d.value.trim()||d.select(),k();";
const SELECT_DEV = "  if (!editable.value.trim()) {\n    editable.select();";
const LIVE_PROD = "r.isDeleted||r.customData?.drawlithHide||(n.push(r),t.set(r.id,r))";
const LIVE_DEV = "    if (!element.isDeleted && !element.customData?.drawlithHide) {\n      elements.push(element);\n      elementsMap.set(";
const edits = [
  [prod, ["r.isDeleted||(n.push(r),t.set(r.id,r))", LIVE_PROD], LIVE_PROD],
  [dev, ["    if (!element.isDeleted) {\n      elements.push(element);\n      elementsMap.set(", LIVE_DEV], LIVE_DEV],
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

// The helpers are found by the shape of their code, because the production build renames them.
const helpers = {
  resizeSingleElement: /([\w$]+)=\((?:[\w$]+,){7}\{shouldInformMutation:[\w$]+=!0,shouldMaintainAspectRatio:/g,
  resizeMultipleElements: /([\w$]+)=\((?:[\w$]+,){5}\{shouldMaintainAspectRatio:[\w$]+=!1,shouldResizeFromCenter:[\w$]+=!1,flipByX:/g,
  updateBoundElements: /([\w$]+)=\([\w$]+,[\w$]+,[\w$]+\)=>\{let\{newSize:[\w$]+,simultaneouslyUpdated:[\w$]+\}=[\w$]+\?\?\{\}/g,
  redrawTextBoundingBox: /([\w$]+)=\([\w$]+,[\w$]+,[\w$]+,[\w$]+=!0\)=>\{let [\w$]+,[\w$]+=\{x:/g,
  updateFrameMembershipOfSelectedElements: /([\w$]+)=\([\w$]+,[\w$]+,[\w$]+\)=>\{let [\w$]+=[\w$]+\.scene\.getSelectedElements\(\{selectedElementIds/g,
  getElementsInResizingFrame: /([\w$]+)=\([\w$]+,[\w$]+,[\w$]+,[\w$]+\)=>\{let [\w$]+=[\w$]+\([\w$]+,[\w$]+\.id\),[\w$]+=new Set\([\w$]+\)/g,
  replaceAllElementsInFrame: /([\w$]+)=\([\w$]+,[\w$]+,[\w$]+,[\w$]+\)=>[\w$]+\([\w$]+\([\w$]+,[\w$]+\),[\w$]+,[\w$]+,[\w$]+\.state\)\.slice\(\)/g,
};
const MARK = "\n/* drawlithEngine */ ";
for (const [file, prodBuild] of [[prod, true], [dev, false]]) {
  // Written afresh each time, so a changed list replaces the old one.
  const src = readFileSync(file, "utf8").split(MARK)[0];
  const fields = Object.entries(helpers).map(([name, shape]) => {
    const found = prodBuild ? [...src.matchAll(shape)].map((m) => m[1]) : src.includes(`\nvar ${name} = (`) ? [name] : [];
    if (found.length !== 1) throw new Error(`patch-excalidraw: ${name} found ${found.length} times in ${file}; update this script for the new engine version`);
    return `${name}: ${found[0]}`;
  });
  writeFileSync(file, `${src}${MARK}export const drawlithEngine = { ${fields.join(", ")} };\n`);
  const index = `${dist}/${prodBuild ? "prod" : "dev"}/index.js`;
  const chunk = file.split("/").pop();
  writeFileSync(index, `${readFileSync(index, "utf8").split(MARK)[0]}${MARK}export { drawlithEngine } from "./${chunk}";\n`);
}
console.log(`Excalidraw patched: text padding ${PADDING}px, screen drawing tagged for dark mode, text opens with a caret, move and resize helpers exported`);
