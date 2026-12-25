import { CaptureUpdateAction, mutateElement } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { IconName } from "@/ui/icons";
import { isNoteSheet, isTextBox } from "./containers";
import type { Engine } from "./engine";
import { isFrame } from "./frames";
import { commit } from "./geometry";
import { isHiddenLayer } from "./hidden";
import { isHiddenBox, shapeLabel, shapeOf } from "./shapes";

/**
 * The board as a list, topmost first. A row is what you would pick up as one thing: a frame with
 * what is in it, a group, a note, a shape with its text, or a single item.
 *
 * A hidden element keeps everything it is and only gains `customData.drawlithHide`. The engine's
 * scene leaves such elements out of its live list (see scripts/patch-excalidraw.mjs), so they are
 * not drawn, clicked, box-selected, snapped to, attached to or exported, while saving, syncing and
 * undo still carry them.
 */
type Hide = { /** The row it was hidden with. */ by: string; /** Where it was in its frame, which may move meanwhile. */ frame?: string; dx?: number; dy?: number };
type Custom = { drawlithHide?: Hide; drawlithName?: string; drawlithGroupNames?: Record<string, string> };
type Els = readonly ExcalidrawElement[];
const custom = (e: { customData?: Record<string, unknown> }) => e.customData as Custom | undefined;

export interface Layer {
  /** The element's id, or the group's. */
  id: string;
  kind: "frame" | "group" | "item";
  icon: IconName;
  name: string;
  /** Every element it carries, frame contents and labels included. */
  ids: string[];
  children: Layer[];
  parent: string | null;
  hidden: boolean;
  locked: boolean;
  /** Items in a group are hidden with the group, never alone, so the group always moves whole. */
  canHide: boolean;
}

const KINDS: Record<string, [string, IconName]> = {
  rectangle: ["Rectangle", "rectangle"],
  diamond: ["Diamond", "diamond"],
  ellipse: ["Ellipse", "ellipse"],
  arrow: ["Arrow", "arrow"],
  line: ["Line", "line"],
  freedraw: ["Drawing", "draw"],
  text: ["Text", "text"],
  image: ["Image", "image"],
  frame: ["Frame", "frame"],
  magicframe: ["Frame", "frame"],
};
const written = (t?: ExcalidrawElement) => (t?.type === "text" ? (t.originalText || t.text).trim().replace(/\s+/g, " ").slice(0, 80) : "");

export function layersOf(elements: Els): Layer[] {
  const live = elements.filter((e) => !e.isDeleted);
  const byId = new Map(live.map((e) => [e.id, e]));
  const labels = new Map<string, ExcalidrawTextElement>();
  const inFrame = new Map<string, ExcalidrawElement[]>();
  const top: ExcalidrawElement[] = [];
  for (const e of live) {
    if (e.type === "text" && e.containerId && byId.has(e.containerId)) {
      labels.set(e.containerId, e);
      continue;
    }
    const frame = e.frameId ? byId.get(e.frameId) : undefined;
    if (frame && isFrame(frame)) inFrame.set(frame.id, [...(inFrame.get(frame.id) ?? []), e]);
    else top.push(e);
  }

  const single = (e: ExcalidrawElement, parent: string | null, grouped: boolean): Layer => {
    const label = labels.get(e.id);
    const children = isFrame(e) ? build(inFrame.get(e.id) ?? [], null, e.id, grouped) : [];
    const [kind, icon] = isTextBox(e) ? (["Text box", "textbox"] as const) : (KINDS[e.type] ?? ["Block", "docPage" as IconName]);
    return {
      id: e.id,
      kind: isFrame(e) ? "frame" : "item",
      icon: shapeOf(e) && !KINDS[shapeOf(e)!.kind] ? "shapes" : icon,
      name: (isFrame(e) ? e.name : custom(e)?.drawlithName) || written(e.type === "text" ? e : label) || shapeLabel(e) || kind,
      ids: [...children.flatMap((c) => c.ids), e.id, ...(label ? [label.id] : [])],
      children,
      parent,
      hidden: isHiddenLayer(e),
      locked: e.locked,
      canHide: !grouped,
    };
  };

  const build = (els: Els, inside: string | null, parent: string | null, grouped: boolean): Layer[] => {
    const byKey = new Map<string, ExcalidrawElement[]>();
    for (const e of els) {
      const at = inside ? e.groupIds.indexOf(inside) : e.groupIds.length;
      const key = at > 0 ? e.groupIds[at - 1] : e.id;
      const had = byKey.get(key);
      if (had) had.push(e);
      else byKey.set(key, [e]);
    }
    return [...byKey]
      .map(([key, members]): Layer => {
        if (key === members[0].id) return single(members[0], parent, grouped);
        // A note or a library shape is made of several elements but is one thing to you.
        const lead = members.find((e) => isNoteSheet(e) || isTextBox(e) || shapeOf(e));
        const piece = !!lead && members.every((e) => e.groupIds[0] === key);
        const children = piece ? [] : build(members, key, key, true);
        const named = members.map((e) => custom(e)?.drawlithGroupNames?.[e.groupIds.indexOf(key)]).find(Boolean);
        const text = piece ? members.map((e) => written(e.type === "text" ? e : labels.get(e.id))).find(Boolean) : "";
        const note = piece && isNoteSheet(lead);
        return {
          id: key,
          kind: "group",
          icon: note ? "note" : piece ? (isTextBox(lead) ? "textbox" : "shapes") : "group",
          name: named || text || (note ? "Sticky note" : piece ? (shapeLabel(lead) ?? "Text box") : "Group"),
          ids: piece ? members.flatMap((e) => [e.id, ...(labels.has(e.id) ? [labels.get(e.id)!.id] : [])]) : children.flatMap((c) => c.ids),
          children,
          parent,
          hidden: members.every(isHiddenLayer),
          locked: members.every((e) => e.locked || isHiddenBox(e)),
          canHide: !grouped,
        };
      })
      .reverse();
  };
  return build(top, null, null, false);
}

/** The elements in a new order, with `moving` just above or just below `target`. */
export function reorder<T extends { id: string }>(elements: readonly T[], moving: ReadonlySet<string>, target: ReadonlySet<string>, above: boolean): T[] {
  const rest = elements.filter((e) => !moving.has(e.id));
  const at = above ? rest.findLastIndex((e) => target.has(e.id)) + 1 : rest.findIndex((e) => target.has(e.id));
  if (at < 0) return [...elements];
  return [...rest.slice(0, at), ...elements.filter((e) => moving.has(e.id)), ...rest.slice(at)];
}

export function moveLayer(engine: Engine, layer: Layer, target: Layer, above: boolean) {
  const { api } = engine;
  const next = reorder(api.getSceneElementsIncludingDeleted(), new Set(layer.ids), new Set(target.ids), above);
  // This gives what moved its new place in the saved order; the commit then records one undo step.
  api.updateScene({ elements: next, captureUpdate: CaptureUpdateAction.EVENTUALLY });
  commit(engine, true);
}

const carried = (engine: Engine, layer: Layer) => {
  const ids = new Set(layer.ids);
  return engine.api.getSceneElementsIncludingDeleted().filter((e) => ids.has(e.id) && !e.isDeleted);
};
const setCustom = (e: ExcalidrawElement, change: Partial<Custom>) => mutateElement(e, { customData: { ...e.customData, ...change } }, false);

export function hideLayer(engine: Engine, layer: Layer, hidden: boolean) {
  const { api } = engine;
  const els = carried(engine, layer);
  const byId = new Map(api.getSceneElementsIncludingDeleted().map((e) => [e.id, e]));
  const ids = new Set(layer.ids);
  for (const e of els) {
    const was = custom(e)?.drawlithHide;
    const frame = e.frameId ? byId.get(e.frameId) : undefined;
    if (hidden) {
      if (!was) setCustom(e, { drawlithHide: { by: layer.id, ...(frame && !ids.has(frame.id) ? { frame: frame.id, dx: e.x - frame.x, dy: e.y - frame.y } : {}) } });
      continue;
    }
    // Something hidden on its own stays hidden when its frame comes back.
    if (!was || (layer.kind === "frame" && was.by !== layer.id)) continue;
    const rest: Record<string, unknown> = { ...e.customData };
    delete rest.drawlithHide;
    const moved = frame && was.frame === frame.id && !frame.isDeleted;
    mutateElement(e, { customData: rest, ...(moved ? { x: frame.x + was.dx!, y: frame.y + was.dy! } : {}) }, false);
  }
  if (hidden) {
    const st = api.getAppState();
    const left = Object.fromEntries(Object.entries(st.selectedElementIds).filter(([id]) => !ids.has(id)));
    api.updateScene({ appState: { selectedElementIds: left, ...(Object.keys(left).length ? {} : { selectedGroupIds: {}, editingGroupId: null }) } as never, captureUpdate: CaptureUpdateAction.EVENTUALLY });
  }
  commit(engine, true);
}

export function lockLayer(engine: Engine, layer: Layer, locked: boolean) {
  for (const e of carried(engine, layer)) mutateElement(e, { locked }, false);
  commit(engine, true);
}

export function renameLayer(engine: Engine, layer: Layer, name: string) {
  const els = carried(engine, layer);
  if (layer.kind === "group") {
    const e = els.find((x) => x.groupIds.includes(layer.id));
    // Kept by its place among the element's groups, which copies share, not by the group's id, which they don't.
    for (const x of els) if (x === e) setCustom(x, { drawlithGroupNames: { ...custom(x)?.drawlithGroupNames, [x.groupIds.indexOf(layer.id)]: name } });
      else if (custom(x)?.drawlithGroupNames?.[x.groupIds.indexOf(layer.id)]) setCustom(x, { drawlithGroupNames: { ...custom(x)!.drawlithGroupNames, [x.groupIds.indexOf(layer.id)]: "" } });
  } else {
    const e = els.find((x) => x.id === layer.id);
    if (e && isFrame(e)) mutateElement(e, { name }, false);
    else if (e) setCustom(e, { drawlithName: name });
  }
  commit(engine, true);
}

/** Selects rows as a click on the board would, groups included. */
export function selectLayers(engine: Engine, layers: readonly Layer[]) {
  const byId = new Map(engine.api.getSceneElements().map((e) => [e.id, e]));
  const els = layers.flatMap((l) => (l.kind === "frame" ? [l.id] : l.ids)).flatMap((id) => byId.get(id) ?? []);
  const parents = new Set(layers.map((l) => l.parent));
  const parent = parents.size === 1 ? [...parents][0] : null;
  engine.api.updateScene({
    appState: {
      selectedElementIds: Object.fromEntries(els.filter((e) => !(e.type === "text" && e.containerId)).map((e) => [e.id, true])),
      selectedGroupIds: Object.fromEntries(layers.filter((l) => l.kind === "group").map((l) => [l.id, true])),
      // A row inside a group is worked on inside that group.
      editingGroupId: parent && !byId.has(parent) ? parent : null,
    } as never,
    captureUpdate: CaptureUpdateAction.EVENTUALLY,
  });
}
