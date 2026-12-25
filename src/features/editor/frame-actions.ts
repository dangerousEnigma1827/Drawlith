import { CaptureUpdateAction, convertToExcalidrawElements, mutateElement } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawFrameLikeElement } from "@excalidraw/excalidraw/element/types";
import type { Engine } from "./engine";
import { isFrame, slideOf, slidesOf } from "./frames";
import { commit } from "./geometry";
import { freeSpot } from "./sticky-note";

/** Ready-made frame sizes, in board units (one unit is one pixel at 100%). */
export const FRAME_SIZES = [
  { id: "wide", name: "Slide", w: 1920, h: 1080, note: "16:9" },
  { id: "classic", name: "Classic slide", w: 1440, h: 1080, note: "4:3" },
  { id: "a4", name: "A4 page", w: 794, h: 1123, note: "Upright" },
  { id: "a4-wide", name: "A4 page, sideways", w: 1123, h: 794, note: "Sideways" },
  { id: "poster", name: "Poster", w: 1191, h: 1684, note: "A2" },
  { id: "square", name: "Square post", w: 1080, h: 1080, note: "1:1" },
  { id: "story", name: "Story", w: 1080, h: 1920, note: "9:16" },
  { id: "banner", name: "Banner", w: 1500, h: 500, note: "3:1" },
  { id: "phone", name: "Phone screen", w: 390, h: 844, note: "Mobile" },
  { id: "desktop", name: "Desktop screen", w: 1440, h: 900, note: "Web" },
] as const;
export type FrameSize = { name: string; w: number; h: number };

const GAP = 80;

/** To the right of a frame, past anything already there. */
function beside(all: readonly ExcalidrawElement[], from: ExcalidrawElement, w: number, h: number) {
  let x = from.x + from.width + GAP;
  const { y } = from;
  for (;;) {
    const inTheWay = all.filter((e) => e.x < x + w + GAP / 2 && e.x + e.width > x - GAP / 2 && e.y < y + h && e.y + e.height > y);
    if (!inTheWay.length) return { x, y };
    x = Math.max(...inTheWay.map((e) => e.x + e.width)) + GAP;
  }
}

/** A new frame of a set size: after the given one, after the last one, or in the middle of the view. */
export function addFrame(engine: Engine, size: FrameSize, after?: ExcalidrawFrameLikeElement) {
  const { api } = engine;
  const all = api.getSceneElements();
  const slides = slidesOf(all);
  const from = after ?? slides.at(-1);
  const { x, y } = from ? beside(all, from, size.w, size.h) : freeSpot(api, size.w, size.h);
  const same = slides.filter((f) => f.name?.startsWith(size.name)).length;
  const [frame] = convertToExcalidrawElements([{ type: "frame", children: [], name: same ? `${size.name} ${same + 1}` : size.name, x, y, width: size.w, height: size.h }] as never) as ExcalidrawFrameLikeElement[];
  const made = { ...frame, x, y, width: size.w, height: size.h } as ExcalidrawFrameLikeElement;
  api.updateScene({ elements: [...api.getSceneElementsIncludingDeleted(), made], appState: { selectedElementIds: { [made.id]: true }, selectedGroupIds: {} } as never, captureUpdate: CaptureUpdateAction.EVENTUALLY });
  // Frames put in an order of your own keep it: the new one goes right after the one it was added to.
  if (slides.some((f) => slideOf(f) !== undefined)) {
    const live = slidesOf(api.getSceneElements()).filter((f) => f.id !== made.id);
    const me = api.getSceneElements().find((e) => e.id === made.id) as ExcalidrawFrameLikeElement;
    live.splice(after ? live.findIndex((f) => f.id === after.id) + 1 : live.length, 0, me);
    number(live);
  }
  commit(engine, true);
  api.setActiveTool({ type: "selection" });
  api.scrollToContent([made], { fitToViewport: true, viewportZoomFactor: 0.7, animate: true, duration: 300 });
}

const setSlide = (f: ExcalidrawElement, change: { drawlithSlide?: number; drawlithSkip?: boolean }) => {
  const next: Record<string, unknown> = { ...f.customData, ...change };
  for (const k of Object.keys(change)) if (next[k] === undefined) delete next[k];
  mutateElement(f, { customData: next }, false);
};
const number = (order: readonly ExcalidrawElement[]) => order.forEach((f, i) => slideOf(f) !== i + 1 && setSlide(f, { drawlithSlide: i + 1 }));

/** Puts a frame earlier or later in the order it is presented and exported in. */
export function moveSlide(engine: Engine, id: string, by: number) {
  const order = slidesOf(engine.api.getSceneElements());
  const at = order.findIndex((f) => f.id === id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= order.length) return;
  order.splice(to, 0, ...order.splice(at, 1));
  number(order);
  commit(engine, true);
}

/** Back to the order frames have on the board. */
export function clearSlideOrder(engine: Engine) {
  for (const f of engine.api.getSceneElements()) if (isFrame(f) && slideOf(f) !== undefined) setSlide(f, { drawlithSlide: undefined });
  commit(engine, true);
}

export function skipSlide(engine: Engine, id: string, skip: boolean) {
  const f = engine.api.getSceneElements().find((e) => e.id === id);
  if (!f) return;
  setSlide(f, { drawlithSkip: skip || undefined });
  commit(engine, true);
}
