import { drawlithEngine, mutateElement } from "@excalidraw/excalidraw";
import type { ElementsMap, ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { Engine } from "./engine";
import { isFrame } from "./frames";
import { isRichBlock, richOf } from "@/features/docs/rich-flatten";
import { fxOf } from "./effects";
import { commit } from "./geometry";
import { shiftRuns } from "./runs";
import { withRuns } from "./text-format";

/** The words looked for, taken literally. */
export const pattern = (query: string, matchCase: boolean) => new RegExp(query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), matchCase ? "gu" : "giu");

/** What an element says, as typed (not as wrapped): its text, a frame's name, or what is in a rich text or code block. The database's `_element_words` is the same. */
export const wordsOf = (e: ExcalidrawElement) => (e.type === "text" ? e.originalText : isFrame(e) ? (e.name ?? "") : isRichBlock(e) ? richOf(e)!.text : "");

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
    let runs = fxOf(t)?.text?.runs;
    if (runs) {
      // One place at a time, so formatting between two of them stays where it is.
      let words = was;
      for (const m of was.matchAll(find)) {
        const at = m.index + words.length - was.length;
        const after = words.slice(0, at) + next + words.slice(at + m[0].length);
        runs = shiftRuns(runs, words, after, at + next.length);
        words = after;
      }
    }
    mutateElement(t, { text, originalText: text, ...(runs ? { customData: withRuns(t, runs) } : {}) }, false);
    drawlithEngine.redrawTextBoundingBox(t, holder, map, false);
    if (!holder && t.autoResize && t.textAlign !== "left") mutateElement(t, { x: x + (width - t.width) / (t.textAlign === "center" ? 2 : 1) }, false);
    drawlithEngine.updateBoundElements(t, map);
  }
  if (changed) commit(engine, true);
  return changed;
}

/** Locked things, and the text inside them, are left alone. So are rich text and code blocks: their words are changed where they are written. */
export const canReplace = (e: ExcalidrawElement, map: ReadonlyMap<string, ExcalidrawElement>) => !isRichBlock(e) && !e.locked && !(e.type === "text" && e.containerId && map.get(e.containerId)?.locked);
