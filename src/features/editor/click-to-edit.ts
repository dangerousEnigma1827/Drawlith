import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { membersOf, selectedContainer } from "./containers";
import type { Engine } from "./engine";

/** How far the engine lets a press wander before it is a drag, in screen pixels. */
const DRAG = 10;

/**
 * A click on a text, text box or note that is already selected starts writing in it, with the caret
 * where you clicked. The engine only edits on a double-click, so two clicks too slow (or too far
 * apart) to be one did nothing: the first selected the text and the second just reset the cursor.
 *
 * The press must find the text already selected and leave it selected and unmoved, so the click
 * that selects, drags, resizes and clicks with a modifier key are all still the engine's.
 */
export function installClickToEdit(stage: HTMLElement, engine: Engine, onEdit: (e: ExcalidrawElement) => void) {
  const { api } = engine;
  let press: { x: number; y: number; text: ExcalidrawElement; at: string } | null = null;
  let opened = false;

  const place = (e: ExcalidrawElement) => [e.x, e.y, e.width, e.height, e.angle].join();
  const selection = () => {
    const ids = api.getAppState().selectedElementIds;
    return api.getSceneElements().filter((e) => ids[e.id]);
  };
  const snapshot = () => selection().map((e) => e.id + place(e)).join("|");

  /** The selected text under a point: a text by itself, or one in the selected note or text box. */
  const textAt = (clientX: number, clientY: number) => {
    const s = api.getAppState();
    if (s.activeTool.type !== "selection" || s.editingTextElement) return null;
    const x = (clientX - s.offsetLeft) / s.zoom.value - s.scrollX;
    const y = (clientY - s.offsetTop) / s.zoom.value - s.scrollY;
    const inside = (e: ExcalidrawElement) => {
      const [dx, dy] = [x - e.x - e.width / 2, y - e.y - e.height / 2];
      const [cos, sin] = [Math.cos(-e.angle), Math.sin(-e.angle)];
      return Math.abs(dx * cos - dy * sin) <= e.width / 2 && Math.abs(dx * sin + dy * cos) <= e.height / 2;
    };
    const selected = selection();
    const elements = api.getSceneElements();
    const box = selectedContainer(selected, elements);
    const [only] = selected;
    const text = box ? (membersOf(box, elements).find(inside) ?? (inside(box) ? box : null)) : selected.length === 1 && only.type === "text" && inside(only) ? only : null;
    if (!text) return null;
    // Something lying over it, like a highlight, is what was clicked.
    const top = engine.app.getElementAtPosition(x, y);
    const at = (e: ExcalidrawElement) => elements.findIndex((o) => o.id === e.id);
    return top && !s.selectedElementIds[top.id] && at(top) > at(text) ? null : text;
  };

  const down = (e: PointerEvent) => {
    press = null;
    if (e.button !== 0 || e.pointerType === "touch" || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !(e.target instanceof HTMLCanvasElement)) return;
    const text = textAt(e.clientX, e.clientY);
    if (text) press = { x: e.clientX, y: e.clientY, text, at: snapshot() };
  };
  const click = (e: MouseEvent) => {
    const p = press;
    press = null;
    // The second click of a double-click is the engine's.
    if (!p || e.detail > 1 || Math.hypot(e.clientX - p.x, e.clientY - p.y) >= DRAG || snapshot() !== p.at) return;
    opened = true;
    onEdit(p.text);
    engine.editText(p.text.id, { x: e.clientX, y: e.clientY });
  };
  // Double-clicking a selected text opens it with the first click; the second lands in the editor,
  // where the browser would select a word. It keeps the caret instead.
  const mousedown = (e: MouseEvent) => {
    if (opened && e.detail > 1 && e.target instanceof HTMLTextAreaElement) e.preventDefault();
    else opened = false;
  };

  stage.addEventListener("pointerdown", down, true);
  stage.addEventListener("mousedown", mousedown, true);
  window.addEventListener("click", click);
  return () => {
    stage.removeEventListener("pointerdown", down, true);
    stage.removeEventListener("mousedown", mousedown, true);
    window.removeEventListener("click", click);
  };
}
