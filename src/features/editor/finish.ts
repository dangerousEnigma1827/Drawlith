import { drawlithEngine, mutateElement } from "@excalidraw/excalidraw";
import type { ElementsMap, ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { chosenIds } from "./editor-ui";
import type { Engine } from "./engine";
import { commit } from "./geometry";
import { isNoteDecoration } from "./sticky-note";
import { fxOf, withFx, type Corners } from "./effects";
import { LINE_HEIGHT } from "./typefaces";

/**
 * Text size, line spacing, corners and opacity at any value, not only the engine's steps. A slider
 * calls these on every move and once more with `done`, so a whole drag is one undo step.
 */

export const TEXT_SIZES = [
  [16, "Caption"],
  [20, "Body"],
  [28, "Heading"],
  [36, "Title"],
  [56, "Display"],
] as const;
export const MIN_TEXT = 8;
export const MAX_TEXT = 400;

export const lineHeightOf = (family: number) => LINE_HEIGHT[family] ?? 1.25;
const SPACINGS = { tight: -0.2, normal: 0, loose: 0.35 } as const;
export type Spacing = keyof typeof SPACINGS;
const spaced = (t: ExcalidrawTextElement, s: Spacing) => Number((lineHeightOf(t.fontFamily) + SPACINGS[s]).toFixed(2));
/** Which of the three spacings a text has, or "own" for any other value. */
export const spacingOf = (t: ExcalidrawTextElement) => (Object.keys(SPACINGS) as Spacing[]).find((s) => Math.abs(spaced(t, s) - t.lineHeight) < 0.005) ?? "own";

function scope(engine: Engine) {
  const map = engine.app.scene.getNonDeletedElementsMap() as ElementsMap;
  const ids = chosenIds(engine.api.getAppState());
  const all = engine.api.getSceneElements();
  return { map, all, chosen: all.filter((e) => ids[e.id]), has: (e: ExcalidrawElement) => ids[e.id] || (e.type === "text" && !!e.containerId && ids[e.containerId]) };
}

/** Changes the selected texts (and those inside selected shapes), then measures them again. */
export function setText(engine: Engine, change: (t: ExcalidrawTextElement) => { fontSize?: number; lineHeight?: number }, done: boolean) {
  const { map, all, has } = scope(engine);
  for (const t of all) {
    if (t.type !== "text" || !has(t)) continue;
    const { x, y, width, height } = t;
    mutateElement(t, change(t) as { fontSize?: number }, false);
    drawlithEngine.redrawTextBoundingBox(t, t.containerId ? (map.get(t.containerId) ?? null) : null, map, false);
    // Free text grows from the side it is aligned to, as with the engine's own sizes.
    if (!t.containerId && t.autoResize)
      mutateElement(t, { x: t.textAlign === "left" ? x : x + (width - t.width) / (t.textAlign === "center" ? 2 : 1), y: y + (height - t.height) / 2 }, false);
    drawlithEngine.updateBoundElements(t, map);
  }
  commit(engine, done);
}

export const setSpacing = (engine: Engine, s: Spacing) => setText(engine, (t) => ({ lineHeight: spaced(t, s) }), true);

/** A typeface, keeping a line spacing you chose: the engine sets every text back to the typeface's own. */
export function setTypeface(engine: Engine, family: number, change: () => void) {
  const { all, has } = scope(engine);
  const own = new Map(all.flatMap((t) => (t.type === "text" && has(t) && spacingOf(t) !== "normal" ? [[t.id, spacingOf(t) === "own" ? t.lineHeight : (spacingOf(t) as Spacing)] as const] : [])));
  change();
  if (!own.size) return;
  setText(
    engine,
    (t) => {
      const was = own.get(t.id);
      return was === undefined ? {} : { lineHeight: typeof was === "number" ? was : spaced({ ...t, fontFamily: family } as ExcalidrawTextElement, was) };
    },
    true,
  );
}

// ---------------------------------------------------------------------------

const ROUNDABLE = new Set(["rectangle", "image", "embeddable", "iframe"]);
export const canRound = (e: ExcalidrawElement) => ROUNDABLE.has(e.type);
/** The roundest corner: half the shorter side, a pill. Beyond a quarter, the engine asks us (see draw-effects.ts). */
export const maxRadius = (e: ExcalidrawElement) => Math.min(e.width, e.height) / 2;
export const cornersOf = (e: ExcalidrawElement) => (e.roundness ? fxOf(e)?.corners : undefined);
/** The corner radius as drawn. Shapes rounded without a radius get the engine's 32. */
export const radiusOf = (e: ExcalidrawElement) => (!e.roundness ? 0 : Math.min(e.roundness.type === 3 ? (e.roundness.value ?? 32) : Infinity, maxRadius(e) / (cornersOf(e) ? 1 : 2)));

export function setRadius(engine: Engine, radius: number, done: boolean) {
  const rounded = scope(engine).chosen.filter((e) => canRound(e) && !isNoteDecoration(e));
  for (const e of rounded) mutateElement(e, { roundness: radius > 0 ? { type: 3, value: radius } : null, customData: withFx(e, { corners: radius > maxRadius(e) / 2 ? "full" : undefined }) }, false);
  commit(engine, done, rounded.map((e) => ({ ...e })));
}

/** Top left, top right, bottom right, bottom left. */
export function setCorners(engine: Engine, corners: Exclude<Corners, "full">, done: boolean) {
  const rects = scope(engine).chosen.filter((e) => e.type === "rectangle" && !isNoteDecoration(e));
  const value = Math.max(...corners);
  for (const e of rects) mutateElement(e, { roundness: value ? { type: 3, value } : null, customData: withFx(e, { corners: value ? corners : undefined }) }, false);
  commit(engine, done, rects.map((e) => ({ ...e })));
}

/** A note's shadow at full strength. */
const SHADOW = 14;
export function setOpacity(engine: Engine, opacity: number, done: boolean) {
  const { all, has } = scope(engine);
  for (const e of all) if (has(e)) mutateElement(e, { opacity: isNoteDecoration(e) && (e.customData as { drawlithNote: string }).drawlithNote === "shadow" ? Math.round((SHADOW * opacity) / 100) : opacity }, false);
  commit(engine, done);
}
