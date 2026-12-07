// The engine pads text inside shapes by a fixed 5px, which crowds labels, notes and text boxes.
// Raise it to 12px in both builds. Idempotent; fails loudly if a new engine version moved it.
import { readFileSync, writeFileSync } from "node:fs";

const PADDING = 12;
const dist = "node_modules/@excalidraw/excalidraw/dist";
const edits = [
  [`${dist}/prod/chunk-K2UTITRG.js`, /,Se=\d+,Vs=\.7,/, `,Se=${PADDING},Vs=.7,`],
  [`${dist}/dev/chunk-4FTI6OG3.js`, /var BOUND_TEXT_PADDING = \d+;/, `var BOUND_TEXT_PADDING = ${PADDING};`],
];
for (const [file, pattern, replacement] of edits) {
  const src = readFileSync(file, "utf8");
  if (!pattern.test(src)) throw new Error(`patch-excalidraw: ${pattern} not found in ${file}; update this script for the new engine version`);
  writeFileSync(file, src.replace(pattern, replacement));
}
console.log(`Excalidraw text padding set to ${PADDING}px`);
