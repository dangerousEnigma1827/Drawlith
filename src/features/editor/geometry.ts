import { CaptureUpdateAction, drawlithEngine, getCommonBounds, mutateElement } from "@excalidraw/excalidraw";
import type { ElementsMap, ExcalidrawArrowElement, ExcalidrawElement, ExcalidrawTextElement, NonDeletedSceneElementsMap } from "@excalidraw/excalidraw/element/types";
import type { Box, Move } from "./arrange";
import { fitOf, fitScene, PAD, resizedFit, rewrap } from "./autosize";
import { isNoteSheet, membersOf, selectedContainer } from "./containers";
import type { Engine } from "./engine";
import { isFrame } from "./frames";
import { isNoteDecoration } from "./sticky-note";

/**
 * Exact position, size and rotation. Everything goes through the engine's own helpers, so attached
 * arrows, labels, groups and frames follow as they do when you drag; one change is one undo step.
 */

type Els = readonly ExcalidrawElement[];
const holderOf = (e: ExcalidrawElement) => (e.type === "text" ? e.containerId : null);
const isArrow = (e: ExcalidrawElement): e is ExcalidrawArrowElement => e.type === "arrow";
const isElbow = (e: ExcalidrawElement) => isArrow(e) && "elbowed" in e && !!e.elbowed;
const endsOf = (e: ExcalidrawElement) => (isArrow(e) ? [e.startBinding?.elementId, e.endBinding?.elementId].filter((id) => !!id) : []);

/** What a selection is measured by: without labels inside shapes and a note's shadow. */
const bodyOf = (selected: Els) => {
  const ids = new Set(selected.map((e) => e.id));
  const body = selected.filter((e) => !isNoteDecoration(e) && !ids.has(holderOf(e) ?? ""));
  return body.length ? body : selected;
};

export interface Geometry {
  x: number;
  y: number;
  w: number;
  h: number;
  /** In degrees; null when the items are turned differently. */
  angle: number | null;
  locked: boolean;
  /** Why a field can't be changed; undefined when it can. */
  move?: string;
  width?: string;
  height?: string;
  rotate?: string;
  /** One image: its proportions are kept unless you say otherwise. */
  image: boolean;
}

export const LOCKED = "Locked. Unlock it to change this.";

export function geometryOf(selected: Els, all: Els): Geometry | null {
  if (!selected.length) return null;
  const box = selectedContainer(selected, all);
  const body = box ? [box] : bodyOf(selected);
  const [x1, y1, x2, y2] = getCommonBounds(body);
  const one = body.length === 1 ? body[0] : null;
  const degrees = body.map((e) => Math.round((((e.angle * 180) / Math.PI) % 360) * 10) / 10);
  const locked = selected.some((e) => e.locked);
  const ids = new Set(selected.map((e) => e.id));
  const attached = body.every((e) => endsOf(e).some((id) => !ids.has(id!)));
  const lock = locked ? LOCKED : undefined;
  const follows = attached ? "This arrow is attached, so it follows its shapes." : undefined;
  const elbow = body.some(isElbow) ? "Elbow arrows find their own way between their ends." : undefined;
  const flat = "A straight line has no size this way.";
  // What never applies comes first: the panel leaves such a field out, and only a lock shows it closed.
  const size = follows ?? elbow;
  return {
    x: x1,
    y: y1,
    w: one ? one.width : x2 - x1,
    h: one ? one.height : y2 - y1,
    angle: degrees.every((d) => d === degrees[0]) ? degrees[0] : null,
    locked,
    move: follows ?? lock,
    width: size ?? ((one ? one.width : x2 - x1) < 0.5 ? flat : lock),
    height: size ?? (one?.type === "text" ? "Follows the text. Change its size or its width." : (one ? one.height : y2 - y1) < 0.5 ? flat : lock),
    rotate: follows ?? elbow ?? (body.some(isFrame) ? "Frames stay level." : degrees.some((d) => d !== degrees[0]) ? "These are turned differently. Select one to change it." : lock),
    image: one?.type === "image",
  };
}

// ---------------------------------------------------------------------------

const board = (engine: Engine) => {
  const { api, app } = engine;
  const all = api.getSceneElements();
  const map = app.scene.getNonDeletedElementsMap() as NonDeletedSceneElementsMap;
  const ids = api.getAppState().selectedElementIds;
  return { api, app, all, map, selected: all.filter((e) => ids[e.id]) };
};

/** Everything that moves with these elements: their labels and what is in their frames. */
function withParts(chosen: Els, all: Els) {
  const ids = new Set(chosen.map((e) => e.id));
  for (const e of all) if (e.frameId && ids.has(e.frameId)) ids.add(e.id);
  for (const e of all) if (ids.has(holderOf(e) ?? "")) ids.add(e.id);
  // An arrow attached to something that stays is not moved; its other end follows what does.
  return all.filter((e) => ids.has(e.id) && !(endsOf(e).some((id) => !ids.has(id!)) || (holderOf(e) && endsOf(all.find((a) => a.id === holderOf(e))!).some((id) => !ids.has(id!)))));
}

function follow(changed: Els, map: ElementsMap) {
  for (const e of changed) drawlithEngine.updateBoundElements(e, map, { simultaneouslyUpdated: changed });
}

/**
 * Puts changes on the board, with everything that fits its text fitted again. The engine keeps the
 * drawing of an element it has seen: pass a copy of one whose line, corners or fill changed in place.
 */
export function commit(engine: Engine, done: boolean, elements?: Els) {
  const { api, app } = engine;
  // Undo can put a value back but not take one away: what had no data of its own is recorded as having had empty data.
  const { snapshot } = (app as unknown as { store: { snapshot: { elements: Map<string, { customData?: object }> } } }).store;
  for (const e of elements ?? []) {
    const was = e.customData && snapshot.elements.get(e.id);
    if (was) was.customData ??= {};
  }
  const changed = new Map(elements?.map((e) => [e.id, e]));
  const now = api.getSceneElementsIncludingDeleted().map((e) => changed.get(e.id) ?? e);
  const fitted = new Map(fitScene(now, api.getAppState())?.map((e) => [e.id, e]));
  app.syncActionResult({ elements: now.map((e) => fitted.get(e.id) ?? e), captureUpdate: done ? CaptureUpdateAction.IMMEDIATELY : CaptureUpdateAction.EVENTUALLY });
  followFitted(engine, [...fitted.values()]);
}

/** Arrows attached to shapes that took a new size for their text keep touching them. */
export function followFitted(engine: Engine, fitted: Els) {
  const map = engine.app.scene.getNonDeletedElementsMap() as NonDeletedSceneElementsMap;
  follow(fitted.flatMap((e) => (e.boundElements?.some((b) => b.type === "arrow") ? (map.get(e.id) ?? []) : [])), map);
}

/** What lands outside its frame leaves it, as when you drag it out. */
function leaveFrames(engine: Engine) {
  const { api, app, all, selected } = board(engine);
  if (!selected.some(isFrame)) drawlithEngine.updateFrameMembershipOfSelectedElements(all, api.getAppState(), app);
}

const shift = (e: ExcalidrawElement, dx: number, dy: number) => mutateElement(e, { x: e.x + dx, y: e.y + dy }, false);

/** Moves the selection so the left or top edge of its bounds is at `value`. */
export function moveTo(engine: Engine, axis: "x" | "y", value: number, done = true) {
  const { all, map, selected } = board(engine);
  const g = geometryOf(selected, all);
  if (!g || g.move) return;
  const moving = withParts(selected, all);
  for (const e of moving) shift(e, axis === "x" ? value - g.x : 0, axis === "y" ? value - g.y : 0);
  follow(moving, map);
  leaveFrames(engine);
  commit(engine, done);
}

/** Moves units (see unitsOf) by their own distances, as one step. */
export function moveUnits(engine: Engine, units: readonly Unit[], moves: readonly Move[], done = true) {
  if (!moves.length) return done ? commit(engine, true) : undefined;
  const { all, map } = board(engine);
  const by = new Map(moves.map((m) => [m.id, m]));
  const moved: ExcalidrawElement[] = [];
  for (const u of units) {
    const m = by.get(u.id);
    if (!m) continue;
    const parts = withParts(all.filter((e) => u.ids.includes(e.id)), all);
    for (const e of parts) shift(e, m.dx, m.dy);
    moved.push(...parts);
  }
  follow(moved, map);
  leaveFrames(engine);
  commit(engine, done);
}

const MIN = 1;

/** Sets the width or height of the selection, keeping its top left corner. */
export function sizeTo(engine: Engine, side: "w" | "h", value: number, ratio: boolean, done = true) {
  const { api, app, all, map, selected } = board(engine);
  const g = geometryOf(selected, all);
  if (!g || (side === "w" ? g.width : g.height)) return;
  const next = Math.max(MIN, value);
  const k = next / g[side];
  const w = side === "w" ? next : ratio ? g.w * k : g.w;
  const h = side === "h" ? next : ratio ? g.h * k : g.h;
  const originals = new Map(all.map((e) => [e.id, { ...e }])) as unknown as ElementsMap;
  const box = selectedContainer(selected, all);
  const body = box ? [box] : bodyOf(selected);
  const one = body.length === 1 ? body[0] : null;

  if (one && isFrame(one)) {
    mutateElement(one, { width: w, height: h }, false);
    follow([one], map);
    const inside = drawlithEngine.getElementsInResizingFrame(all, one, api.getAppState(), map);
    return commit(engine, done, drawlithEngine.replaceAllElementsInFrame(all, inside, one, app));
  }
  if (one?.type === "text") {
    // A text's width is where it wraps; its height follows.
    mutateElement(one, { ...rewrap(one, w), autoResize: false }, false);
    follow([one], map);
  } else if (one) {
    const resize = (e: ExcalidrawElement) => drawlithEngine.resizeSingleElement(w, h, e, originals.get(e.id)!, map, originals, "se", { shouldInformMutation: false });
    resize(one);
    if (box?.groupIds[0]) {
      for (const e of selected) if (isNoteDecoration(e) && e.groupIds[0] === box.groupIds[0]) resize(e);
      if (isNoteSheet(box)) for (const t of membersOf(box, all)) if (!t.autoResize) mutateElement(t, rewrap(t, Math.max(40, box.x + box.width - PAD - t.x)), false);
    }
  } else {
    drawlithEngine.resizeMultipleElements(selected, map, side === "w" ? "e" : "s", app.scene, originals, { nextWidth: w, nextHeight: h, shouldMaintainAspectRatio: ratio });
  }
  // A size you give a shape that fits its text is its smallest from now on, as when you drag a side.
  for (const e of body) if (fitOf(e)) mutateElement(e, { customData: { ...e.customData, drawlithFit: resizedFit(e) } }, false);
  commit(engine, done);
}

const TURN = 2 * Math.PI;

/** Turns the selection about its middle until it stands at `degrees`. */
export function rotateTo(engine: Engine, degrees: number, done = true) {
  const { all, map, selected } = board(engine);
  const g = geometryOf(selected, all);
  if (!g || g.rotate || g.angle === null) return;
  const by = ((degrees - g.angle) * Math.PI) / 180;
  const box = selectedContainer(selected, all);
  const [x1, y1, x2, y2] = getCommonBounds(box ? [box] : bodyOf(selected));
  const [cx, cy] = [(x1 + x2) / 2, (y1 + y2) / 2];
  const turning = withParts(selected, all);
  const byId = new Map(all.map((e) => [e.id, e]));
  for (const e of turning) {
    const [a, b, c, d] = getCommonBounds([e]);
    const [ex, ey] = [(a + c) / 2 - cx, (b + d) / 2 - cy];
    const holder = byId.get(holderOf(e) ?? "");
    mutateElement(
      e,
      {
        x: e.x + ex * Math.cos(by) - ey * Math.sin(by) - ex,
        y: e.y + ex * Math.sin(by) + ey * Math.cos(by) - ey,
        // The label of an arrow stays level.
        ...(holder && isArrow(holder) ? {} : { angle: (((e.angle + by) % TURN) + TURN) % TURN }),
      } as Partial<ExcalidrawTextElement>,
      false,
    );
  }
  follow(turning, map);
  commit(engine, done);
}

// ---------------------------------------------------------------------------

/** Something that is spaced as one piece: a group, a note, a labelled shape, or a single item. */
type Unit = Box & { ids: string[] };

/** The pieces a selection is made of. Attached arrows are not pieces: they follow their shapes. */
export function unitsOf(selected: Els, editingGroup: string | null): Unit[] {
  const byKey = new Map<string, ExcalidrawElement[]>();
  const ids = new Set(selected.map((e) => e.id));
  for (const e of selected) {
    if (ids.has(holderOf(e) ?? "")) continue;
    const at = editingGroup ? e.groupIds.indexOf(editingGroup) : e.groupIds.length;
    const group = at > 0 ? e.groupIds[at - 1] : undefined;
    if (!group && endsOf(e).length) continue;
    const key = group ?? e.id;
    byKey.set(key, [...(byKey.get(key) ?? []), e]);
  }
  return [...byKey].map(([id, els]) => {
    const [x1, y1, x2, y2] = getCommonBounds(bodyOf(els));
    return { id, ids: els.map((e) => e.id), x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  });
}
