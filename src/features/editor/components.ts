import { CaptureUpdateAction, convertToExcalidrawElements, drawlithEngine, mutateElement, newElementWith } from "@excalidraw/excalidraw";
import type { ElementsMap, ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";
import { blobToDataURL, hashBlob, prepareImage } from "@/features/sync/files";
import { assetById, assetFiles, putAsset, type Asset, type Drawn } from "./assets";
import type { Engine } from "./engine";
import { isFrame } from "./frames";
import { commit } from "./geometry";
import { freeSpot } from "./sticky-note";

/**
 * Components: something you drew, kept to use again. Each use on a board remembers where it came
 * from, element by element, in customData.drawlithPart, so a change to the component can be given to
 * its uses. Nothing changes on a board by itself: you choose when a use takes the newer version.
 */
type Part = {
  /** The component, and the version this was made from. */
  c: string;
  v: number;
  /** Which of the component's elements this is. */
  i: number;
  /** For text: the component's own words, to tell apart the ones changed here. */
  t?: string;
};
type El = ExcalidrawElement;
export const partOf = (e: El) => (e.customData as { drawlithPart?: Part } | undefined)?.drawlithPart;

const uid = () => crypto.randomUUID();
const box = (els: readonly El[]) => {
  const x = Math.min(...els.map((e) => e.x));
  const y = Math.min(...els.map((e) => e.y));
  return { x, y, w: Math.max(...els.map((e) => e.x + e.width)) - x, h: Math.max(...els.map((e) => e.y + e.height)) - y };
};

/** A copy with new ids, still tied together the way they were; ties to anything else are dropped. */
export function fresh(els: readonly El[], idFor: (e: El) => string = uid): El[] {
  const ids = new Map(els.map((e) => [e.id, idFor(e)]));
  const groups = new Map<string, string>();
  const group = (g: string) => groups.get(g) ?? groups.set(g, uid()).get(g)!;
  const end = (b: { elementId: string } | null | undefined) => (b && ids.has(b.elementId) ? { ...b, elementId: ids.get(b.elementId)! } : null);
  return els.map(
    (e) =>
      ({
        ...structuredClone(e),
        id: ids.get(e.id)!,
        index: null,
        groupIds: e.groupIds.map(group),
        frameId: (e.frameId && ids.get(e.frameId)) || null,
        boundElements: e.boundElements?.flatMap((b) => (ids.has(b.id) ? [{ ...b, id: ids.get(b.id)! }] : [])) ?? null,
        ...("containerId" in e ? { containerId: (e.containerId && ids.get(e.containerId)) || null } : {}),
        ...("startBinding" in e ? { startBinding: end(e.startBinding), endBinding: end(e.endBinding) } : {}),
      }) as unknown as El,
  );
}

const isLabel = (e: El) => e.type === "text" && !!e.containerId;
/** One thing: a single element with its label, or one group. */
const outerGroup = (e: El) => e.groupIds[e.groupIds.length - 1];
const isOne = (els: readonly El[]) => els.filter((e) => !isLabel(e)).length === 1 || (!!els.length && !!outerGroup(els[0]) && els.every((e) => outerGroup(e) === outerGroup(els[0])));

/** The selection with what belongs to it: labels, and what is in a frame. */
function withParts(engine: Engine, whole: boolean) {
  const { api } = engine;
  const picked = api.getAppState().selectedElementIds;
  const all = api.getSceneElements();
  if (whole) return [...all];
  const has = (id?: string | null) => !!id && !!picked[id];
  return all.filter((e) => has(e.id) || has(e.frameId) || (e.type === "text" && has(e.containerId)));
}

/** As kept: placed at the origin, each element knowing its number. A number stays with its element. */
function drawn(els: readonly El[], v: number): Drawn {
  const b = box(els);
  let next = 1 + Math.max(-1, ...els.map((e) => partOf(e)?.i ?? -1));
  const used = new Set<number>();
  const elements = els.map((e) => {
    let i = partOf(e)?.i ?? next++;
    if (used.has(i)) i = next++;
    used.add(i);
    return { ...e, x: e.x - b.x, y: e.y - b.y, frameId: els.some((f) => f.id === e.frameId) ? e.frameId : null, locked: false, customData: { ...e.customData, drawlithPart: { i } } } as unknown as El;
  });
  return { elements, v, files: [...new Set(els.flatMap((e) => (e.type === "image" && e.fileId ? [e.fileId as string] : [])))] };
}

const picturesOf = (engine: Engine, d: Drawn) => {
  const all = engine.api.getFiles();
  return Object.fromEntries(d.files.flatMap((id) => (all[id] ? [[id, all[id]]] : [])));
};
export class TooLarge extends Error {}
const check = (d: Drawn) => {
  // The server's own limit is 5 MB.
  if (JSON.stringify(d).length > 4.5 * 1024 * 1024) throw new TooLarge();
  return d;
};
const mark = (e: El, a: Asset<"component">, i: number): El =>
  ({ ...e, customData: { ...e.customData, drawlithPart: { c: a.id, v: a.data.v, i, ...(e.type === "text" ? { t: e.originalText } : {}) } } }) as El;

const nameFor = (els: readonly El[]) => {
  const e = els[0];
  const custom = e?.customData as { drawlithName?: string; drawlithGroupNames?: Record<string, string> } | undefined;
  const words = els.find((x): x is ExcalidrawTextElement => x.type === "text" && !!x.originalText.trim());
  return custom?.drawlithName ?? Object.values(custom?.drawlithGroupNames ?? {})[0] ?? words?.originalText.trim().split("\n")[0].slice(0, 40) ?? (els.length === 1 && e.type === "image" ? "Picture" : "Component");
};

/** Keeps the selection as a component. When it is one thing, it becomes the first use of it. */
export async function saveComponent(engine: Engine) {
  const els = withParts(engine, false);
  if (!els.length) return null;
  const bare = els.map((e) => ({ ...e, customData: { ...e.customData, drawlithPart: undefined } }) as El);
  const data = check(drawn(bare, 1));
  const asset = await putAsset({ kind: "component", name: nameFor(els), data }, picturesOf(engine, data));
  if (isOne(els) && !els.some(isFrame)) commit(engine, true, els.map((e, n) => newElementWith(mark(e, asset, partOf(data.elements[n])!.i), {}, true)));
  return asset;
}

export async function saveTemplate(engine: Engine, name: string, whole: boolean) {
  const els = withParts(engine, whole);
  if (!els.length) return null;
  const data = check(drawn(els.map((e) => ({ ...e, customData: { ...e.customData, drawlithPart: undefined } }) as El), 1));
  return putAsset({ kind: "template", name, data }, picturesOf(engine, data));
}

/** What goes on a board: marked as uses of the component, and together in one group. */
export function usesOf(asset: Asset<"component">): El[] {
  const els = asset.data.elements;
  const linked = !els.some(isFrame);
  const group = linked && !isOne(els) ? [uid()] : [];
  return els.map((e) => {
    const made = linked ? mark(e, asset, partOf(e)!.i) : ({ ...e, customData: { ...e.customData, drawlithPart: undefined } } as El);
    return { ...made, groupIds: [...made.groupIds, ...group] } as El;
  });
}

/** What a template puts on a board: ordinary drawings. */
export const plainOf = (d: Drawn) => d.elements.map((e) => ({ ...e, customData: { ...e.customData, drawlithPart: undefined } }) as El);

export async function insertComponent(engine: Engine, asset: Asset<"component">) {
  const { api } = engine;
  const pictures = await assetFiles(asset);
  if (pictures.length) api.addFiles(pictures);
  const made = fresh(usesOf(asset));
  const b = box(made);
  const at = freeSpot(api, b.w, b.h);
  const placed = made.map((e) => ({ ...e, x: e.x + at.x, y: e.y + at.y }) as El);
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), ...placed],
    appState: {
      selectedElementIds: Object.fromEntries(placed.filter((e) => !isLabel(e)).map((e) => [e.id, true])),
      selectedGroupIds: Object.fromEntries(placed.flatMap((e) => (outerGroup(e) ? [[outerGroup(e), true]] : []))),
      editingGroupId: null,
    } as never,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  api.setActiveTool({ type: "selection" });
}

/** The use these elements are, if they are all of the same one. */
export function linkedUse(selected: readonly El[], all: readonly El[]) {
  const c = selected[0] && partOf(selected[0])?.c;
  if (!c || !selected.every((e) => partOf(e)?.c === c || isLabel(e)) || !isOne(selected)) return null;
  const g = outerGroup(selected[0]);
  const ids = new Set(selected.map((e) => e.id));
  const els = g ? all.filter((e) => e.groupIds.includes(g)) : all.filter((e) => ids.has(e.id) || (e.type === "text" && !!e.containerId && ids.has(e.containerId)));
  return { component: c, v: Math.min(...els.map((e) => partOf(e)?.v ?? Infinity)), els };
}

/** Every use of a component on a board, each as its elements. */
function uses(all: readonly El[], component: string): El[][] {
  const found = new Map<string, El[]>();
  for (const e of all) {
    if (partOf(e)?.c !== component || (isLabel(e) && !outerGroup(e))) continue;
    const key = outerGroup(e) ?? e.id;
    if (found.has(key)) continue;
    const use = linkedUse([e], all);
    if (use) found.set(key, use.els);
  }
  return [...found.values()];
}

/**
 * A use as the component is now, in the same place. Elements keep their ids, so arrows from outside
 * stay attached; words changed in this use stay changed. The size is the component's.
 */
export function renewed(use: readonly El[], asset: Asset<"component">): { next: El[]; removed: El[] } {
  const was = new Map(use.map((e) => [partOf(e)?.i, e]));
  const at = box(use);
  const mine = new Set(use.map((e) => e.id));
  const made = fresh(usesOf(asset), (e) => was.get(partOf(e)!.i)?.id ?? uid());
  const outer = outerGroup(use[0]);
  const next = made.map((e) => {
    const old = was.get(partOf(e)!.i);
    const words = old?.type === "text" && e.type === "text" && old.originalText !== partOf(old)?.t ? { text: old.originalText, originalText: old.originalText } : {};
    const outside = old?.boundElements?.filter((b) => !mine.has(b.id)) ?? [];
    const group = outerGroup(e);
    return {
      ...e,
      ...words,
      x: e.x + at.x,
      y: e.y + at.y,
      // The group it was in stays the group it is in.
      groupIds: group && outer ? [...e.groupIds.slice(0, -1), outer] : e.groupIds,
      frameId: use[0].frameId,
      boundElements: [...(e.boundElements ?? []), ...outside],
      version: Math.max(e.version, old?.version ?? 0) + 1,
      versionNonce: Math.floor(Math.random() * 2 ** 31),
    } as unknown as El;
  });
  const kept = new Set(next.map((e) => e.id));
  return { next, removed: use.filter((e) => !kept.has(e.id)) };
}

async function renew(engine: Engine, asset: Asset<"component">, which: El[][]) {
  if (!which.length) return;
  const { api, app } = engine;
  const pictures = await assetFiles(asset);
  if (pictures.length) api.addFiles(pictures);
  let scene = [...api.getSceneElementsIncludingDeleted()] as El[];
  const changed: El[] = [];
  for (const use of which) {
    const { next, removed } = renewed(use, asset);
    const ids = new Set(use.map((e) => e.id));
    // In the layer its topmost element was in.
    const top = scene.findLastIndex((e) => ids.has(e.id));
    const before = scene.slice(0, top + 1).filter((e) => !ids.has(e.id));
    scene = [...before, ...removed.map((e) => ({ ...e, isDeleted: true, version: e.version + 1 }) as El), ...next, ...scene.slice(top + 1)];
    changed.push(...next);
  }
  api.updateScene({ elements: scene, captureUpdate: CaptureUpdateAction.EVENTUALLY });
  const map = app.scene.getNonDeletedElementsMap() as ElementsMap;
  for (const { id } of changed) {
    const e = map.get(id);
    if (!e) continue;
    if (e.type === "text" && e.originalText !== partOf(e)?.t) drawlithEngine.redrawTextBoundingBox(e, e.containerId ? (map.get(e.containerId) ?? null) : null, map, false);
    drawlithEngine.updateBoundElements(e, map);
  }
  commit(engine, true);
}

const latest = (id: string) => assetById(id) as Asset<"component"> | undefined;

/** This use becomes the component, and every other use on this board follows. */
export async function updateComponent(engine: Engine, use: NonNullable<ReturnType<typeof linkedUse>>) {
  const was = latest(use.component);
  if (!was) return;
  const data = check(drawn(use.els, was.data.v + 1));
  // The component's words are what this use says now.
  const asset = await putAsset({ ...was, data }, picturesOf(engine, data));
  const numbers = data.elements.map((e) => partOf(e)!.i);
  const marked = use.els.map((e, n) => newElementWith(mark(e, asset, numbers[n]), {}, true));
  const mine = new Set(use.els.map((e) => e.id));
  const others = uses(engine.api.getSceneElements(), asset.id).filter((els) => !els.some((e) => mine.has(e.id)));
  commit(engine, !others.length, marked);
  await renew(engine, asset, others);
  return others.length;
}

export async function takeLatest(engine: Engine, use: NonNullable<ReturnType<typeof linkedUse>>) {
  const asset = latest(use.component);
  if (asset) await renew(engine, asset, [use.els]);
}

export function unlink(engine: Engine, use: NonNullable<ReturnType<typeof linkedUse>>) {
  for (const e of use.els) {
    const custom: Record<string, unknown> = { ...e.customData };
    delete custom.drawlithPart;
    mutateElement(e, { customData: custom }, false);
  }
  commit(engine, true);
}

/** Keeps a picture file (also an SVG) as a component. */
export async function savePicture(file: File) {
  const blob = await prepareImage(file);
  const [id, dataURL] = await Promise.all([hashBlob(blob), blobToDataURL(blob)]);
  const picture = new Image();
  picture.src = dataURL;
  await picture.decode();
  // An SVG may not say how large it is.
  const [w, h] = [picture.naturalWidth || 240, picture.naturalHeight || 240];
  const k = Math.min(1, 480 / Math.max(w, h));
  const [e] = convertToExcalidrawElements([{ type: "image", fileId: id as never, status: "saved", x: 0, y: 0, width: w * k, height: h * k }]) as El[];
  const found = { [id]: { id, mimeType: blob.type, dataURL, created: Date.now() } } as unknown as BinaryFiles;
  return putAsset({ kind: "component", name: file.name.replace(/\.[^.]+$/, ""), data: drawn([e], 1) }, found);
}
