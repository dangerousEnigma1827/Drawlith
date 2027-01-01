import { drawlithEngine, newElementWith } from "@excalidraw/excalidraw";
import type { ElementsMap, ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { fxOf, withFx, type Fx, type LineStyle, type PictureLook, type TextFx } from "./effects";
import { capsOf, has, leftoversOf } from "./capabilities";
import { chosenIds } from "./editor-ui";
import type { Engine } from "./engine";
import { isFrame } from "./frames";
import { commit } from "./geometry";
import { setMark, type MarkKey } from "./runs";
import { withRuns } from "./text-format";

/** One change to the effects of the selection. A slider sends many, the last with `done`. */
export type FxChange =
  | { kind: "gradient"; value: Fx["gradient"] }
  | { kind: "shadow"; value: Fx["shadow"] }
  | { kind: "line"; value: LineStyle | "solid" | "dashed" | "dotted" }
  | { kind: "shape"; value: Fx["shape"] }
  /** Merged with what is there, or replacing all of it. */
  | { kind: "picture"; value: PictureLook; whole?: boolean }
  | { kind: "text"; value: Partial<TextFx> }
  /** Formatting for all the words of a text. */
  | { kind: "mark"; key: MarkKey; value: boolean }
  | { kind: "frame"; value: string };

const clean = <T extends object>(o: T) => {
  const kept = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== 0 && v !== "transparent"));
  return Object.keys(kept).length ? (kept as T) : undefined;
};

function changeFor(e: ExcalidrawElement, c: FxChange): Record<string, unknown> | null {
  if (c.kind === "frame") {
    if (!isFrame(e)) return null;
    const custom = { ...e.customData, drawlithFrameFill: c.value };
    if (c.value === "transparent") delete (custom as { drawlithFrameFill?: string }).drawlithFrameFill;
    return { customData: custom };
  }
  if (e.locked) return null;
  switch (c.kind) {
    case "gradient":
      // The first colour is the plain fill too: what an older Drawlith, or a pattern fill, shows.
      return has(e, "gradient") ? { customData: withFx(e, { gradient: c.value }), ...(c.value ? { backgroundColor: c.value.stops[0], fillStyle: "solid" } : {}) } : null;
    case "shadow":
      return !has(e, "shadow") || (e.type === "text" && e.containerId) ? null : { customData: withFx(e, { shadow: c.value }) };
    case "line": {
      if (!has(e, "lineStyle")) return null;
      const own = c.value === "long" || c.value === "dashdot" || c.value === "double" ? c.value : undefined;
      return { strokeStyle: !own ? c.value : own === "double" ? "solid" : "dashed", customData: withFx(e, { line: own }) };
    }
    case "shape":
      return e.type === "image" ? { customData: withFx(e, { shape: c.value }) } : null;
    case "picture":
      return e.type === "image" ? { customData: withFx(e, { picture: clean({ ...(c.whole ? {} : fxOf(e)?.picture), ...c.value }) }) } : null;
    case "mark":
      return e.type === "text" ? { customData: withRuns(e, setMark(fxOf(e)?.text?.runs ?? [], 0, e.originalText.length, c.key, c.value || undefined)) } : null;
    case "text":
      if (e.type !== "text" || ("curve" in c.value && e.containerId)) return null;
      // A column of set width can't be bent: its lines become the ones that were typed.
      return { customData: withFx(e, { text: clean({ ...fxOf(e)?.text, ...c.value }) }), ...(c.value.curve && !e.autoResize ? { autoResize: true, text: e.originalText } : {}) };
  }
}

export function setFx(engine: Engine, change: FxChange, done: boolean) {
  const { api, app } = engine;
  const ids = chosenIds(api.getAppState());
  const map = app.scene.getNonDeletedElementsMap() as ElementsMap;
  const next: ExcalidrawElement[] = [];
  const words = change.kind === "text" || change.kind === "mark";
  // A text box's shadow is the box's, not its words' as well.
  const { reach } = capsOf(api.getSceneElements().filter((e) => ids[e.id]), map);
  for (const e of api.getSceneElements()) {
    if (words ? !ids[e.id] && !(e.type === "text" && e.containerId && ids[e.containerId]) : !reach.has(e.id)) continue;
    const props = changeFor(e, change);
    if (!props) continue;
    const made = newElementWith(e, props as { opacity?: number });
    next.push(made);
    // Letter spacing and a bend change the size of a text.
    if (change.kind !== "text" || !("spacing" in change.value || "curve" in change.value) || made.type !== "text") continue;
    const t = made as ExcalidrawTextElement;
    const { x, width } = t;
    drawlithEngine.redrawTextBoundingBox(t, t.containerId ? (map.get(t.containerId) ?? null) : null, map, false);
    // A bend opens and closes around its middle.
    const middle = "curve" in change.value || t.textAlign === "center";
    if (!t.containerId && t.autoResize && (middle || t.textAlign !== "left")) (t as { x: number }).x = x + (width - t.width) / (middle ? 2 : 1);
  }
  if (next.length || done) commit(engine, done, next);
}

/** Takes away what these have from an older Drawlith and is no longer offered for them. */
export function clearLeftovers(engine: Engine, chosen: readonly ExcalidrawElement[]) {
  const next = chosen.flatMap((e) => {
    const left = e.locked ? [] : leftoversOf(e);
    if (!left.length) return [];
    const fill = left.includes("unused fill");
    const fx = { ...(left.includes("shadow") ? { shadow: undefined } : {}), ...(fill ? { gradient: undefined } : {}), ...(left.includes("line effect") ? { line: undefined } : {}) };
    return [newElementWith(e, { customData: withFx(e, fx), ...(fill ? { backgroundColor: "transparent" } : {}) } as { opacity?: number })];
  });
  if (next.length) commit(engine, true, next);
}
