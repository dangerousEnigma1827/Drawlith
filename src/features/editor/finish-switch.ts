import { drawlithEngine, FONT_FAMILY, mutateElement } from "@excalidraw/excalidraw";
import type { ElementsMap, ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { Engine } from "./engine";
import { lineHeightOf } from "./finish";
import { commit } from "./geometry";
import { isNoteDecoration } from "./sticky-note";

/**
 * The same drawing as a sketch or polished, and back. What the switch changed is remembered on each
 * element, so switching back returns exactly what was there, unless you changed it yourself meanwhile.
 */
export type Finish = "sketch" | "polished";
type Style = { roughness?: number; fontFamily?: number; lineHeight?: number };
type Kept = { to: Finish; was: Style; set: Style };

const HAND = 5;
const SANS = 6;
/** Typefaces that mean something else: code stays code in both. */
const CODE = new Set([3, 8]);
const HANDS = new Set([1, HAND]);
const keptOf = (e: ExcalidrawElement) => (e.customData as { drawlithFinish?: Kept } | undefined)?.drawlithFinish;
const DRAWN = new Set(["rectangle", "ellipse", "diamond", "line", "arrow"]);

/** How these look now, or null when they are mixed or have nothing to tell by. */
export function finishOf(els: readonly ExcalidrawElement[]): Finish | null {
  const seen = new Set<Finish>();
  for (const e of els) {
    if (isNoteDecoration(e)) continue;
    if (DRAWN.has(e.type)) seen.add(e.roughness ? "sketch" : "polished");
    else if (e.type === "text" && !CODE.has(e.fontFamily)) seen.add(HANDS.has(e.fontFamily) ? "sketch" : "polished");
  }
  return seen.size === 1 ? [...seen][0] : null;
}

/** What the switch changes on one element; null for nothing. */
export function finishFor(e: ExcalidrawElement, to: Finish): Record<string, unknown> | null {
  if (e.locked || isNoteDecoration(e)) return null;
  const now: Style = e.type === "text" ? { fontFamily: e.fontFamily, lineHeight: e.lineHeight } : { roughness: e.roughness };
  const kept = keptOf(e);
  const rest: Record<string, unknown> = { ...e.customData };
  delete rest.drawlithFinish;
  if (kept && kept.to !== to) {
    const back = Object.fromEntries(Object.entries(kept.was).filter(([k]) => now[k as keyof Style] === kept.set[k as keyof Style]));
    return { ...back, customData: rest };
  }
  let set: Style | null = null;
  if (e.type === "text") {
    if (CODE.has(e.fontFamily) || HANDS.has(e.fontFamily) === (to === "sketch")) return null;
    const fontFamily = to === "sketch" ? HAND : SANS;
    // A line height you chose stays; the typeface's own is swapped for the new one's.
    set = { fontFamily, lineHeight: Math.abs(e.lineHeight - lineHeightOf(e.fontFamily)) < 0.005 ? lineHeightOf(fontFamily) : e.lineHeight };
  } else if (DRAWN.has(e.type) && !!e.roughness !== (to === "sketch")) set = { roughness: to === "sketch" ? 1 : 0 };
  return set && { ...set, customData: { ...rest, drawlithFinish: { to, was: now, set } satisfies Kept } };
}

/** These elements with the text inside them and what is in the frames among them. */
export function finishScope(chosen: readonly ExcalidrawElement[], all: readonly ExcalidrawElement[]) {
  const ids = new Set(chosen.map((e) => e.id));
  for (const e of all) if (e.frameId && ids.has(e.frameId)) ids.add(e.id);
  return all.filter((e) => ids.has(e.id) || (e.type === "text" && !!e.containerId && ids.has(e.containerId)));
}

export async function setFinish(engine: Engine, chosen: readonly ExcalidrawElement[], to: Finish) {
  const map = engine.app.scene.getNonDeletedElementsMap() as ElementsMap;
  const names = Object.fromEntries(Object.entries(FONT_FAMILY).map(([n, id]) => [id, n]));
  const changes = finishScope(chosen, engine.api.getSceneElements()).flatMap((e) => {
    const change = finishFor(e, to);
    return change ? [{ e, change }] : [];
  });
  // Typefaces must be here before text is measured with them.
  await Promise.all([...new Set(changes.map((c) => c.change.fontFamily as number | undefined))].map((f) => f && document.fonts.load(`20px "${names[f]}"`))).catch(() => {});
  for (const { e, change } of changes) {
    const { x, width } = e;
    mutateElement(e, change as { roughness?: number }, false);
    if (e.type !== "text") continue;
    const t = e as ExcalidrawTextElement;
    drawlithEngine.redrawTextBoundingBox(t, t.containerId ? (map.get(t.containerId) ?? null) : null, map, false);
    if (!t.containerId && t.autoResize && t.textAlign !== "left") mutateElement(t, { x: x + (width - t.width) / (t.textAlign === "center" ? 2 : 1) }, false);
  }
  if (changes.length) commit(engine, true, changes.map(({ e }) => ({ ...e })));
}
