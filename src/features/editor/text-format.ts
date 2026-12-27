import { mutateElement, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { ascentOf, fontOf, widthOf, writingWidth } from "./autosize";
import { curveOf, fxOf, spacingPx, withFx } from "./effects";
import { BARS, clearMarks, markIn, pieces, setMark, shiftRuns, type Mark, type MarkKey, type Run } from "./runs";

/**
 * Formatting part of a text while you write it. The engine's own editor, a plain textarea, stays the
 * one that is typed in. When there is formatting, its letters are see-through and a copy behind it
 * shows them formatted; the widths are the same, so the caret and the selection line up. That is also
 * why some of the words can't have a size or typeface of their own: the engine measures, wraps and
 * edits a text in one font.
 *
 * The engine closes its editor when it loses focus. While focus is in Drawlith's formatting controls
 * (marked `data-words`) the editor is `held` open instead, with its selection shown by the copy.
 */
type Editing = { t: HTMLTextAreaElement; e: ExcalidrawTextElement; value: string; mirror?: HTMLDivElement; held?: boolean };
let now: Editing | null = null;
/** The last press was on the formatting controls. */
let pressed = false;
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

/**
 * Puts the editor exactly where the text is drawn, with the same lines. The engine squeezes it at the
 * edge of the screen, which wraps the words anew, and turns it about a middle of its own.
 */
function place(t: HTMLTextAreaElement, e: ExcalidrawTextElement) {
  const wraps = !!e.containerId || !e.autoResize;
  // One long line scrolls inside the editor at the edge of the screen, so the caret stays in sight.
  if (!wraps && parseFloat(t.style.width) < e.width) return;
  const zoom = Number(/scale\(([\d.e-]+)\)/.exec(t.style.transform)?.[1] ?? 1);
  const width = wraps ? writingWidth(e) : e.width;
  // The room to spare goes where the lines don't start from.
  const before = (width - e.width) * (e.textAlign === "left" ? 0 : e.textAlign === "right" ? 1 : 0.5);
  Object.assign(t.style, {
    width: `${width}px`,
    marginLeft: `${-before}px`,
    transformOrigin: `${before + e.width / 2}px ${e.height / 2}px`,
    transform: t.style.transform.replace(/translate\([^)]*\)/, `translate(${(e.width * (zoom - 1)) / 2}px, ${(e.height * (zoom - 1)) / 2}px)`),
  });
}

/** Called each time the engine places or styles its open text editor. */
export function styleEditor(t: HTMLTextAreaElement, e: ExcalidrawTextElement) {
  // Letters as the canvas sets them, whatever the page around the editor asks for.
  Object.assign(t.style, { letterSpacing: `${spacingPx(e)}px`, textRendering: "auto", fontFeatureSettings: "normal", marginLeft: "0", marginTop: "0", transformOrigin: "" });
  // The engine decides once, as writing starts; a text written in a shape starts to wrap on the way.
  if (!e.containerId) Object.assign(t.style, e.autoResize ? { whiteSpace: "pre", wordBreak: "normal" } : { whiteSpace: "pre-wrap", wordBreak: "break-word" });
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
  } else place(t, e);
  paint();
}

/** Plain ink on a highlight stays dark, also in dark mode (see draw-effects.ts). */
const ON_BAND = "#1b1d24";

function paint() {
  if (!now?.t.parentElement) return;
  const { t, e } = now;
  const runs = runsOf(e);
  if (!runs.length && !now.held) {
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
  const [a, b] = now.held ? [t.selectionStart, t.selectionEnd] : [0, 0];
  const cut = pieces(runs, 0, t.value.length).flatMap(({ from, to, mark }) => {
    const at = [from, ...[a, b].filter((x) => x > from && x < to), to];
    return at.slice(1).map((end, i) => ({ from: at[i], to: end, mark }));
  });
  const ascent = ascentOf(fontOf(e));
  /** A bar where the canvas draws it (see draw-effects.ts). The span is padded so that it fits on it. */
  const bar = ([top, height]: readonly [number, number], color: string) => `linear-gradient(${color} 0 0) 0 ${ascent + (1 + top) * e.fontSize}px / 100% ${height * e.fontSize}px no-repeat`;
  m.replaceChildren(
    ...cut.map(({ from, to, mark }) => {
      const span = document.createElement("span");
      span.textContent = t.value.slice(from, to);
      if (mark.b) span.style.setProperty("-webkit-text-stroke", "0.045em currentcolor");
      if (mark.i) span.style.fontStyle = "italic";
      if (mark.c) span.style.color = mark.c;
      if (mark.h && !mark.c) span.style.color = ON_BAND;
      const bars = [
        // The browser hides the selection of a field without focus.
        from >= a && to <= b && "linear-gradient(rgb(from var(--cobalt) r g b / .3) 0 0) 0 1em / 100% calc(100% - 2em) no-repeat",
        mark.s && bar(BARS.s, "currentcolor"),
        mark.u && bar(BARS.u, "currentcolor"),
        mark.h && bar(BARS.h, mark.h),
      ].filter(Boolean);
      if (bars.length) Object.assign(span.style, { padding: "1em 0", background: bars.join(", ") });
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

function change(edit: (runs: readonly Run[], a: number, b: number) => Run[]) {
  if (!now) return;
  const [a, b] = reach(now.t);
  if (a === b) return;
  // A new element, not the old one changed in place: the engine keeps the drawing of one it has seen,
  // and tells nobody (sync, undo, the panel) about a change it wasn't told of itself.
  now.e = newElementWith(now.e, { customData: withRuns(now.e, edit(runsOf(now.e), a, b)) });
  save(now.e);
  paint();
  changed();
}
/** Formats what is selected in the open editor. What all of it has already is taken away. */
export const formatSelection = (key: MarkKey, value: Mark[MarkKey] = true) => change((runs, a, b) => setMark(runs, a, b, key, markIn(runs, a, b, key) === value ? undefined : value));
/** The same without taking away: undefined does that. */
export const setFormat = (key: MarkKey, value: Mark[MarkKey]) => change((runs, a, b) => setMark(runs, a, b, key, value));
export const clearFormat = () => change(clearMarks);
/** Back to the words, still selected. */
export function focusWords() {
  if (!now?.t.isConnected) return false;
  now.t.focus({ preventScroll: true });
  return true;
}

export interface Selected {
  rect: DOMRect;
  words: string;
  /** The colour the letters have: their own, or the whole text's; null when mixed. */
  color: string | null;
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
    if (!now?.t.isConnected || (!now.held && document.activeElement !== now.t)) return null;
    const { selectionStart: a, selectionEnd: b } = now.t;
    const words = now.t.value.slice(a, b).trim();
    if (!words) return null;
    if (snapshot) return snapshot;
    const runs = runsOf(now.e);
    const marks = Object.fromEntries((["b", "i", "u", "s", "c", "h"] as const).map((k) => [k, markIn(runs, a, b, k)])) as Selected["marks"];
    const colors = new Set(pieces(runs, a, b).map(({ mark }) => mark.c ?? (mark.h ? ON_BAND : now!.e.strokeColor)));
    return (snapshot = { rect: now.t.getBoundingClientRect(), words, color: colors.size === 1 ? [...colors][0] : null, marks });
  },
};

const KEYS: Record<string, MarkKey> = { KeyB: "b", KeyI: "i", KeyU: "u" };
/** Puts a formatted text on the board. */
let save: (e: ExcalidrawTextElement) => void = () => {};
export function installTextFormat(onFormat: typeof save) {
  save = onFormat;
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
  const inControls = (t: EventTarget | null) => t instanceof Element && !!t.closest("[data-words]");
  const onBlur = (ev: FocusEvent) => {
    // Focus went to the controls, or to a window they opened (the eyedropper).
    if (!now || ev.target !== now.t || !(ev.relatedTarget ? inControls(ev.relatedTarget) : pressed)) return;
    ev.stopPropagation();
    now.held = true;
    paint();
    changed();
  };
  /** Focus left the controls for elsewhere: the engine finishes the text, as it would have at once. */
  const letGo = () => {
    if (!now?.held) return;
    now.held = pressed = false;
    now.t.dispatchEvent(new FocusEvent("blur"));
  };
  const onFocus = (ev: FocusEvent) => {
    if (!now) return;
    if (ev.target !== now.t) return void (inControls(ev.target) || letGo());
    pressed = false;
    if (!now.held) return;
    now.held = false;
    paint();
    changed();
  };
  const onPress = (ev: PointerEvent) => {
    pressed = inControls(ev.target);
    if (pressed || !now?.held || ev.target === now.t) return;
    // A colour typed but not entered is applied first.
    (document.activeElement as HTMLElement | null)?.blur();
    // A press on the board is the engine's to handle.
    if (!(ev.target instanceof HTMLCanvasElement)) letGo();
  };
  window.addEventListener("blur", onBlur, true);
  document.addEventListener("focusin", onFocus);
  window.addEventListener("pointerdown", onPress, true);
  document.addEventListener("input", onInput, true);
  window.addEventListener("keydown", onKey, true);
  document.addEventListener("selectionchange", changed);
  document.addEventListener("select", changed, true);
  return () => {
    window.removeEventListener("blur", onBlur, true);
    document.removeEventListener("focusin", onFocus);
    window.removeEventListener("pointerdown", onPress, true);
    document.removeEventListener("input", onInput, true);
    window.removeEventListener("keydown", onKey, true);
    document.removeEventListener("selectionchange", changed);
    document.removeEventListener("select", changed, true);
  };
}
