import { mutateElement } from "@excalidraw/excalidraw";
import type { ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { fontOf, widthOf } from "./autosize";
import { curveOf, fxOf, spacingPx, withFx } from "./effects";
import { markIn, pieces, setMark, shiftRuns, type Mark, type MarkKey, type Run } from "./runs";

/**
 * Formatting part of a text while you write it. The engine's own editor, a plain textarea, stays the
 * one that is typed in. When there is formatting, its letters are see-through and a copy behind it
 * shows them formatted; the widths are the same, so the caret and the selection line up.
 */
type Editing = { t: HTMLTextAreaElement; e: ExcalidrawTextElement; value: string; mirror?: HTMLDivElement };
let now: Editing | null = null;
const listeners = new Set<() => void>();
const changed = () => {
  snapshot = null;
  listeners.forEach((l) => l());
};

const runsOf = (e: ExcalidrawTextElement): readonly Run[] => fxOf(e)?.text?.runs ?? [];
/** The text's custom data with other formatting. */
export function withRuns(e: ExcalidrawTextElement, runs: Run[]) {
  const text = { ...fxOf(e)?.text, runs };
  if (!runs.length) delete (text as { runs?: Run[] }).runs;
  return withFx(e, { text: Object.keys(text).length ? text : undefined });
}

/** Called each time the engine places or styles its open text editor. */
export function styleEditor(t: HTMLTextAreaElement, e: ExcalidrawTextElement) {
  t.style.letterSpacing = `${spacingPx(e)}px`;
  if (now?.t !== t) {
    now?.mirror?.remove();
    now = { t, e, value: e.originalText };
    const mine = now;
    // It isn't on the page yet, and leaves it without telling.
    queueMicrotask(() => {
      const parent = t.parentElement;
      if (!parent) return;
      paint();
      const gone = new MutationObserver(() => {
        if (t.isConnected) return;
        gone.disconnect();
        mine.mirror?.remove();
        if (now === mine) now = null;
        changed();
      });
      gone.observe(parent, { childList: true });
    });
  }
  now.e = e;
  // A bent text is written straight, just above its arc, which bends along as you type.
  const w = curveOf(e) ? Math.max(...e.text.split("\n").map((l) => widthOf(l, fontOf(e)))) + 2 : 0;
  if (w) {
    const zoom = Number(/scale\(([\d.]+)\)/.exec(t.style.transform)?.[1] ?? 1);
    const lines = e.text.split("\n").length;
    Object.assign(t.style, { marginLeft: `${(parseFloat(t.style.width) - w) / 2}px`, width: `${w}px`, marginTop: `${-(lines * e.lineHeight * e.fontSize + 10) * zoom}px` });
  } else if (t.style.marginTop) Object.assign(t.style, { marginLeft: "", marginTop: "" });
  paint();
}

function paint() {
  if (!now?.t.parentElement) return;
  const { t, e } = now;
  const runs = runsOf(e);
  if (!runs.length) {
    now.mirror?.remove();
    now.mirror = undefined;
    t.style.removeProperty("-webkit-text-fill-color");
    return;
  }
  if (!now.mirror) {
    now.mirror = document.createElement("div");
    now.mirror.setAttribute("aria-hidden", "true");
    t.before(now.mirror);
  }
  const m = now.mirror;
  m.dir = t.dir;
  m.className = t.className;
  m.style.cssText = t.style.cssText;
  m.style.removeProperty("-webkit-text-fill-color");
  m.style.pointerEvents = "none";
  t.style.setProperty("-webkit-text-fill-color", "transparent");
  m.replaceChildren(
    ...pieces(runs, 0, t.value.length).map(({ from, to, mark }) => {
      const span = document.createElement("span");
      span.textContent = t.value.slice(from, to);
      if (mark.b) span.style.setProperty("-webkit-text-stroke", "0.045em currentcolor");
      if (mark.i) span.style.fontStyle = "italic";
      if (mark.u || mark.s) span.style.textDecoration = `${mark.u ? "underline " : ""}${mark.s ? "line-through" : ""}`;
      if (mark.c) span.style.color = mark.c;
      if (mark.h) {
        span.style.background = mark.h;
        if (!mark.c) span.style.color = "#1b1d24";
      }
      return span;
    }),
  );
}

/** The word at the caret when nothing is selected. */
function reach(t: HTMLTextAreaElement): [number, number] {
  let [a, b] = [t.selectionStart, t.selectionEnd];
  if (a === b) {
    while (a > 0 && /[\p{L}\p{N}'’_-]/u.test(t.value[a - 1])) a--;
    while (b < t.value.length && /[\p{L}\p{N}'’_-]/u.test(t.value[b])) b++;
  }
  return [a, b];
}

/** Formats what is selected in the open editor. An on/off kind is turned off when all of it has it. */
export function formatSelection(key: MarkKey, value: Mark[MarkKey] = true) {
  if (!now) return;
  const [a, b] = reach(now.t);
  if (a === b) return;
  const runs = runsOf(now.e);
  const has = markIn(runs, a, b, key);
  mutateElement(now.e, { customData: withRuns(now.e, setMark(runs, a, b, key, has === value ? undefined : value)) }, false);
  paint();
  changed();
}

export interface Selected {
  rect: DOMRect;
  marks: Record<MarkKey, Mark[MarkKey] | null>;
}
let snapshot: Selected | null = null;
/** The formatting of what is selected in the open editor, for the small bar above it. */
export const selection = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  get(): Selected | null {
    if (!now?.t.isConnected || document.activeElement !== now.t) return null;
    const { selectionStart: a, selectionEnd: b } = now.t;
    if (a === b || !now.t.value.slice(a, b).trim()) return null;
    const runs = runsOf(now.e);
    snapshot ??= { rect: now.t.getBoundingClientRect(), marks: Object.fromEntries((["b", "i", "u", "s", "c", "h"] as const).map((k) => [k, markIn(runs, a, b, k)])) as Selected["marks"] };
    return snapshot;
  },
};

const KEYS: Record<string, MarkKey> = { KeyB: "b", KeyI: "i", KeyU: "u" };
export function installTextFormat() {
  const onInput = (ev: Event) => {
    // Before the engine takes the new text: the formatting moves in the same change.
    if (!now || ev.target !== now.t) return;
    const runs = runsOf(now.e);
    if (runs.length) mutateElement(now.e, { customData: withRuns(now.e, shiftRuns(runs, now.value, now.t.value, now.t.selectionStart)) }, false);
    now.value = now.t.value;
    changed();
  };
  const onKey = (ev: KeyboardEvent) => {
    if (!now || ev.target !== now.t || !(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
    const key = ev.shiftKey ? (ev.code === "KeyX" ? "s" : undefined) : KEYS[ev.code];
    if (!key) return;
    ev.preventDefault();
    ev.stopPropagation();
    formatSelection(key);
  };
  document.addEventListener("input", onInput, true);
  window.addEventListener("keydown", onKey, true);
  document.addEventListener("selectionchange", changed);
  document.addEventListener("select", changed, true);
  return () => {
    document.removeEventListener("input", onInput, true);
    window.removeEventListener("keydown", onKey, true);
    document.removeEventListener("selectionchange", changed);
    document.removeEventListener("select", changed, true);
  };
}
