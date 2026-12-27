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
// 6. It calls Drawlith's own painter, `globalThis.drawlithDraw` (see src/features/editor/draw-effects.ts),
//    around its drawing: before an element is drawn, after one is written to SVG, beneath everything
//    (frame backgrounds), for the room effects need on the element's cached image and around an export,
//    for letter spacing in the font it measures with, and to redraw when a frame's background changes.
//    Without a painter it draws as it always did.
// 7. For a shape whose size Drawlith looks after (see src/features/editor/autosize.ts) it asks the same
//    object how wide the text may be and where it goes, and never resizes the shape for its text. The
//    height it has for text is then NaN, which fails each of the engine's "too tall" and "shrink" checks.
// 8. Before it ties a text to the shape it is written in, it asks the same object whether to, and which
//    groups the text joins (see src/features/editor/free-text.ts). Mostly it is a text of its own.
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
const D = "globalThis.drawlithDraw?.";
/** [file, the engine's code, ours, ...what ours was before]: found as is, once. */
const hooks = [
  // Room on the cached image.
  [prod, 'ri=e=>{switch(e.type){case"freedraw":return e.strokeWidth*12;case"text":return e.fontSize/2;default:return 20}}', `ri=e=>(e.type==="freedraw"?e.strokeWidth*12:e.type==="text"?e.fontSize/2:20)+(${D}pad(e)??0)`],
  [dev, 'var getCanvasPadding = (element) => {\n  switch', `var getCanvasPadding = (element) => enginePadding(element) + (${D}pad(element) ?? 0);\nvar enginePadding = (element) => {\n  switch`],
  // Drawing an element.
  [prod, 'ni=(e,t,n,r,o)=>{switch(e.type){case"rectangle":case"iframe"', `ni=(e,t,n,r,o)=>{if(${D}draw(e,t,n,r,o,ni,he))return;switch(e.type){case"rectangle":case"iframe"`],
  [dev, "var drawElementOnCanvas = (element, rc, context, renderConfig, appState) => {\n", `var drawElementOnCanvas = (element, rc, context, renderConfig, appState) => {\n  if (${D}draw(element, rc, context, renderConfig, appState, drawElementOnCanvas, ShapeCache)) return;\n`],
  // Redrawing when the frame around it changes.
  [prod, "containingFrameOpacity:We(e,t)?.opacity||100", `containingFrameOpacity:${D}frameKey(We(e,t),e,t)??(We(e,t)?.opacity||100)`, `containingFrameOpacity:${D}frameKey(We(e,t))??(We(e,t)?.opacity||100)`],
  [prod, "l=We(e,t)?.opacity||100", `l=${D}frameKey(We(e,t),e,t)??(We(e,t)?.opacity||100)`, `l=${D}frameKey(We(e,t))??(We(e,t)?.opacity||100)`],
  [dev, "containingFrameOpacity: getContainingFrame(element, elementsMap)?.opacity || 100", `containingFrameOpacity: ${D}frameKey(getContainingFrame(element, elementsMap), element, elementsMap) ?? (getContainingFrame(element, elementsMap)?.opacity || 100)`, `containingFrameOpacity: ${D}frameKey(getContainingFrame(element, elementsMap)) ?? (getContainingFrame(element, elementsMap)?.opacity || 100)`],
  [dev, "const containingFrameOpacity = getContainingFrame(element, elementsMap)?.opacity || 100", `const containingFrameOpacity = ${D}frameKey(getContainingFrame(element, elementsMap), element, elementsMap) ?? (getContainingFrame(element, elementsMap)?.opacity || 100)`, `const containingFrameOpacity = ${D}frameKey(getContainingFrame(element, elementsMap)) ?? (getContainingFrame(element, elementsMap)?.opacity || 100)`],
  // Beneath everything, on canvas and in SVG.
  [prod, "let m=new Set;o.forEach(E=>{E.groupIds.length>0&&a.frameToHighlight", `${D}under(p,o,a);let m=new Set;o.forEach(E=>{E.groupIds.length>0&&a.frameToHighlight`],
  [dev, "  const groupsToBeAddedToFrame = /* @__PURE__ */ new Set();\n  visibleElements.forEach(", `  ${D}under(context, visibleElements, appState);\n  const groupsToBeAddedToFrame = /* @__PURE__ */ new Set();\n  visibleElements.forEach(`],
  [prod, "q2=(e,t,n,r,o,i)=>{r&&(e.filter(", `q2=(e,t,n,r,o,i)=>{r&&(${D}underSvg(r,e,i),e.filter(`],
  [dev, "  if (!svgRoot) {\n    return;\n  }\n  elements.filter(", `  if (!svgRoot) {\n    return;\n  }\n  ${D}underSvg(svgRoot, elements, renderConfig);\n  elements.filter(`],
  // Writing an element to SVG.
  [prod, "wi=(e,t,n,r,o,i,a,s)=>{let d={x:i,y:a}", `wi=(...q)=>{let n=q[3].childNodes.length;engineSvg(...q),${D}svg(q[0],q[3],n,q[5],q[6])},engineSvg=(e,t,n,r,o,i,a,s)=>{let d={x:i,y:a}`],
  [dev, "var renderElementToSvg = (element, elementsMap, rsvg, svgRoot, files, offsetX, offsetY, renderConfig) => {", `var renderElementToSvg = (...args) => {\n  const before = args[3].childNodes.length;\n  engineSvg(...args);\n  ${D}svg(args[0], args[3], before, args[5], args[6]);\n};\nvar engineSvg = (element, elementsMap, rsvg, svgRoot, files, offsetX, offsetY, renderConfig) => {`],
  // Room around an export.
  [prod, "ss=(e,t)=>{let[n,r,o,i]=$e(e),a=dt(n,o)+t*2,s=dt(r,i)+t*2;return[n,r,a,s]}", `ss=(e,t)=>{let[n,r,o,i]=$e(e),m=${D}room(e)??0,a=dt(n,o)+t*2+m*2,s=dt(r,i)+t*2+m*2;return[n-m,r-m,a,s]}`],
  [dev, "  const height = distance(minY, maxY) + exportPadding * 2;\n  return [minX, minY, width, height];", `  const height = distance(minY, maxY) + exportPadding * 2;\n  const room = ${D}room(elements) ?? 0;\n  return [minX - room, minY - room, width + room * 2, height + room * 2];`],
  // Letter spacing.
  [prod, "Ee=({fontSize:e,fontFamily:t})=>`${e}px ${ea({fontFamily:t})}`", `Ee=q=>\`\${q.fontSize}px \${ea({fontFamily:q.fontFamily})}\${${D}font(q)??""}\``],
  [dev, "var getFontString = ({\n  fontSize,\n  fontFamily\n}) => {\n  return `${fontSize}px ${getFontFamilyString({ fontFamily })}`;\n};", `var getFontString = (text) => \`\${text.fontSize}px \${getFontFamilyString({ fontFamily: text.fontFamily })}\${${D}font(text) ?? ""}\`;`],
  // Corners rounder than a quarter of the side, and each corner on its own.
  [prod, "var it=(e,t)=>{if(t.roundness?.type===ot.PROPORTIONAL_RADIUS", `var it=(e,t)=>{let q=${D}radius(e,t);if(q!=null)return q;if(t.roundness?.type===ot.PROPORTIONAL_RADIUS`],
  [dev, "var getCornerRadius = (x, element) => {\n", `var getCornerRadius = (x, element) => {\n  const own = ${D}radius(x, element);\n  if (own != null) return own;\n`],
  [prod, "i=t.path(`M ${d} 0 L ${a-d} 0", `i=t.path(${D}corners(e)??\`M \${d} 0 L \${a-d} 0`],
  [dev, "        shape = generator.path(\n          `M ${r} 0 L ${w - r} 0", `        shape = generator.path(\n          ${D}corners(element) ?? \`M \${r} 0 L \${w - r} 0`],
  // The box of a text along an arc.
  [prod, "i=B6(r,o,n);return{width:Dd(r,t),height:i}}", `i=B6(r,o,n);return ${D}measure(r,t,n)??{width:Dd(r,t),height:i}}`],
  [dev, "  const width = getTextWidth(_text, font);\n  return { width, height };", `  const width = getTextWidth(_text, font);\n  return ${D}measure(_text, font, lineHeight) ?? { width, height };`],
  // One word wrap for everything. Its character widths are then no longer collected: no widest one means "measure".
  [prod, "en=(e,t,n)=>{if(!Number.isFinite(n)||n<0)return e;", `en=(e,t,n)=>{if(!Number.isFinite(n)||n<0)return e;let q=${D}wrap(e,t,n);if(q!=null)return q;`],
  [dev, "  if (!Number.isFinite(maxWidth) || maxWidth < 0) {\n    return text;\n  }\n", `  if (!Number.isFinite(maxWidth) || maxWidth < 0) {\n    return text;\n  }\n  const own = ${D}wrap(text, font, maxWidth);\n  if (own != null) return own;\n`],
  [prod, "let n=t.filter(r=>r!==void 0);return Math.max(...n)", "let n=t.filter(r=>r!==void 0);return Math.max(0,...n)"],
  [dev, "return Math.max(...cacheWithOutEmpty);", "return Math.max(0, ...cacheWithOutEmpty);"],
  // Text in shapes that keep their size or their proportions.
  [prod, "Tt=(e,t)=>{let{width:n}=e;", `Tt=(e,t)=>{let q=${D}textRoom(e);if(q)return q;let{width:n}=e;`],
  [dev, "var getBoundTextMaxWidth = (container, boundTextElement) => {\n", `var getBoundTextMaxWidth = (container, boundTextElement) => {\n  const own = ${D}textRoom(container);\n  if (own) return own;\n`],
  [prod, "Ar=(e,t)=>{let{height:n}=e;", `Ar=(e,t)=>{if(${D}holds(e))return NaN;let{height:n}=e;`],
  [dev, "var getBoundTextMaxHeight = (container, boundTextElement) => {\n", `var getBoundTextMaxHeight = (container, boundTextElement) => {\n  if (${D}holds(container)) return NaN;\n`],
  [prod, "R2=(e,t,n)=>{", `R2=(e,t,n)=>{let q=${D}placeText(e,t);if(q)return q;`],
  [dev, "var computeBoundTextPosition = (container, boundTextElement, elementsMap) => {\n", `var computeBoundTextPosition = (container, boundTextElement, elementsMap) => {\n  const own = ${D}placeText(container, boundTextElement);\n  if (own) return own;\n`],
  [prod, "if(a.width>d){let p=qa(a.width,t.type)", `if(a.width>d&&!${D}holds(t)){let p=qa(a.width,t.type)`],
  [dev, "    if (metrics.width > maxContainerWidth) {", `    if (metrics.width > maxContainerWidth && !${D}holds(container)) {`],
  // Whether a text written in a shape is tied to it, and the groups it is in when it isn't.
  [`${dist}/prod/index.js`, "i&&s&&(ue(i,this.scene.getNonDeletedElementsMap())||(l=!0))", `i&&s&&${D}bindsText(i,this.scene.getNonDeletedElementsMap())!==!1&&(ue(i,this.scene.getNonDeletedElementsMap())||(l=!0))`, `i&&s&&${D}bindsText(i)!==!1&&(ue(i,this.scene.getNonDeletedElementsMap())||(l=!0))`],
  [`${dist}/dev/index.js`, "      if (container && parentCenterPosition) {\n", `      if (container && parentCenterPosition && ${D}bindsText(container, this.scene.getNonDeletedElementsMap()) !== false) {\n`, `      if (container && parentCenterPosition && ${D}bindsText(container) !== false) {\n`],
  [`${dist}/prod/index.js`, ":i?c=ue(m[0],this.scene.getNonDeletedElementsMap())", `:i&&${D}bindsText(i,this.scene.getNonDeletedElementsMap())!==!1?c=ue(m[0],this.scene.getNonDeletedElementsMap())`, `:i&&${D}bindsText(i)!==!1?c=ue(m[0],this.scene.getNonDeletedElementsMap())`],
  [`${dist}/dev/index.js`, "        } else if (container) {\n", `        } else if (container && ${D}bindsText(container, this.scene.getNonDeletedElementsMap()) !== false) {\n`, `        } else if (container && ${D}bindsText(container) !== false) {\n`],
  [`${dist}/prod/index.js`, "groupIds:i?.groupIds??[]", `groupIds:${D}newTextIn(i,!!s,this.scene.getNonDeletedElements())??i?.groupIds??[]`],
  [`${dist}/dev/index.js`, "groupIds: container?.groupIds ?? []", `groupIds: ${D}newTextIn(container, !!parentCenterPosition, this.scene.getNonDeletedElements()) ?? container?.groupIds ?? []`],
  // The first text in a shape.
  [`${dist}/prod/index.js`, "E=Math.max(i.height,T),w=Math.max(i.width,x);P(i,", `q=${D}newLabel(i),E=q?i.height:Math.max(i.height,T),w=q?i.width:Math.max(i.width,x);P(i,`],
  [
    `${dist}/dev/index.js`,
    "        const newHeight = Math.max(container.height, minHeight);\n        const newWidth = Math.max(container.width, minWidth);\n",
    `        const keeps = ${D}newLabel(container);\n        const newHeight = keeps ? container.height : Math.max(container.height, minHeight);\n        const newWidth = keeps ? container.width : Math.max(container.width, minWidth);\n`,
  ],
  // The open text editor, each time the engine styles it.
  [`${dist}/prod/index.js`, "maxHeight:`${qg}px`}),d.scrollTop=0,", `maxHeight:\`\${qg}px\`}),${D}editor(d,O),d.scrollTop=0,`],
  [`${dist}/dev/index.js`, "        maxHeight: `${editorMaxHeight}px`\n      });\n", `        maxHeight: \`\${editorMaxHeight}px\`\n      });\n      ${D}editor(editable, updatedTextElement);\n`],
];
const edits = [
  ...hooks.map(([file, original, ours, ...older]) => [file, [original, ours, ...older], () => ours]),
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
    const [original, patched, ...older] = pattern;
    const found = [original, ...older].find((code) => src.includes(code));
    out = src.includes(patched) ? src : found ? src.replace(found, replacement) : null;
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
  Fonts: /([\w$]+)=[\w$]+,[\w$]+=\([\w$]+,[\w$]+,[\w$]+\)=>\{let\{unitsPerEm:/g,
  replaceAllElementsInFrame: /([\w$]+)=\([\w$]+,[\w$]+,[\w$]+,[\w$]+\)=>[\w$]+\([\w$]+\([\w$]+,[\w$]+\),[\w$]+,[\w$]+,[\w$]+\.state\)\.slice\(\)/g,
};
const MARK = "\n/* drawlithEngine */ ";
for (const [file, prodBuild] of [[prod, true], [dev, false]]) {
  // Written afresh each time, so a changed list replaces the old one.
  const src = readFileSync(file, "utf8").split(MARK)[0];
  const fields = Object.entries(helpers).map(([name, shape]) => {
    const found = prodBuild ? [...src.matchAll(shape)].map((m) => m[1]) : new RegExp(`\\nvar ${name} = [(_]`).test(src) ? [name] : [];
    if (found.length !== 1) throw new Error(`patch-excalidraw: ${name} found ${found.length} times in ${file}; update this script for the new engine version`);
    return `${name}: ${found[0]}`;
  });
  writeFileSync(file, `${src}${MARK}export const drawlithEngine = { ${fields.join(", ")} };\n`);
  const index = `${dist}/${prodBuild ? "prod" : "dev"}/index.js`;
  const chunk = file.split("/").pop();
  writeFileSync(index, `${readFileSync(index, "utf8").split(MARK)[0]}${MARK}export { drawlithEngine } from "./${chunk}";\n`);
}
console.log(`Excalidraw patched: text padding ${PADDING}px, screen drawing tagged for dark mode, text opens with a caret, move and resize helpers exported`);
