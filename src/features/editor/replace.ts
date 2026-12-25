import { drawlithEngine, mutateElement } from "@excalidraw/excalidraw";
import type { ElementsMap, ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { Engine } from "./engine";
import { isFrame } from "./frames";
import { commit } from "./geometry";

/** The words looked for, taken literally. */
export const pattern = (query: string, matchCase: boolean) => new RegExp(query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), matchCase ? "gu" : "giu");

/** What an element says, as typed (not as wrapped): its text, or a frame's name. */
export const wordsOf = (e: ExcalidrawElement) => (e.type === "text" ? e.originalText : isFrame(e) ? (e.name ?? "") : "");

/** Replaces words in these texts and frame names, fits what they are in, and says how many it changed. One undo step. */
export function replaceWords(engine: Engine, ids: ReadonlySet<string>, find: RegExp, next: string) {
  const map = engine.app.scene.getNonDeletedElementsMap() as ElementsMap;
  let changed = 0;
  for (const e of engine.api.getSceneElements()) {
    if (!ids.has(e.id) || !canReplace(e, map)) continue;
    const was = wordsOf(e);
    // A function, so "$&" and the like are typed as they are.
    const now = was.replace(find, () => next);
    if (now === was) continue;
    changed++;
    if (isFrame(e)) {
      mutateElement(e, { name: now }, false);
      continue;
    }
    const t = e as ExcalidrawTextElement;
    const holder = t.containerId ? (map.get(t.containerId) ?? null) : null;
    if (!now.trim() && !holder) {
      mutateElement(t, { isDeleted: true }, false);
      continue;
    }
    // A label left with no words stays, blank, as when you clear it: its box is still written in.
    const text = now.trim() ? now : " ";
    const { x, width } = t;
    mutateElement(t, { text, originalText: text }, false);
    drawlithEngine.redrawTextBoundingBox(t, holder, map, false);
    if (!holder && t.autoResize && t.textAlign !== "left") mutateElement(t, { x: x + (width - t.width) / (t.textAlign === "center" ? 2 : 1) }, false);
    drawlithEngine.updateBoundElements(t, map);
  }
  if (changed) commit(engine, true);
  return changed;
}

/** Locked things, and the text inside them, are left alone. */
export const canReplace = (e: ExcalidrawElement, map: ReadonlyMap<string, ExcalidrawElement>) => !e.locked && !(e.type === "text" && e.containerId && map.get(e.containerId)?.locked);
