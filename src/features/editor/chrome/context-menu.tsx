"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState } from "@excalidraw/excalidraw/types";
import { useEffect, useLayoutEffect, useRef } from "react";
import { MenuRow, menuItemClass } from "@/ui/menu";
import type { IconName } from "@/ui/icons";
import type { Engine, EngineAction } from "../engine";
import { ALT, MOD, SHIFT } from "./keys";

/** Drawlith's words for the engine's context actions. Actions not listed here are not offered. */
const LABELS: Record<string, { label: string; icon?: IconName; shortcut?: string; danger?: boolean }> = {
  cut: { label: "Cut", shortcut: `${MOD}X` },
  copy: { label: "Copy", shortcut: `${MOD}C` },
  paste: { label: "Paste", shortcut: `${MOD}V` },
  copyAsPng: { label: "Copy as PNG", shortcut: `${SHIFT}${ALT}C` },
  selectAll: { label: "Select all", shortcut: `${MOD}A` },
  unlockAllElements: { label: "Unlock everything", icon: "unlock" },
  gridMode: { label: "Show grid", icon: "grid", shortcut: `${MOD}'` },
  objectsSnapMode: { label: "Snap to objects", icon: "magnet", shortcut: `${ALT}S` },
  selectAllElementsInFrame: { label: "Select everything in frame" },
  removeAllElementsFromFrame: { label: "Take everything out of frame" },
  wrapSelectionInFrame: { label: "Put in a frame", icon: "frame" },
  cropEditor: { label: "Crop image" },
  copyStyles: { label: "Copy style", shortcut: `${MOD}${ALT}C` },
  pasteStyles: { label: "Paste style", shortcut: `${MOD}${ALT}V` },
  group: { label: "Group", icon: "group", shortcut: `${MOD}G` },
  ungroup: { label: "Ungroup", icon: "ungroup", shortcut: `${MOD}${SHIFT}G` },
  autoResize: { label: "Fit box to text" },
  unbindText: { label: "Separate text from shape" },
  bindText: { label: "Put text in shape" },
  wrapTextInContainer: { label: "Put text in a box" },
  addToLibrary: { label: "Add to library", icon: "library" },
  sendBackward: { label: "Send backward", icon: "backward", shortcut: `${MOD}[` },
  bringForward: { label: "Bring forward", icon: "forward", shortcut: `${MOD}]` },
  sendToBack: { label: "Send to back", icon: "backmost", shortcut: `${MOD}${SHIFT}[` },
  bringToFront: { label: "Bring to front", icon: "front", shortcut: `${MOD}${SHIFT}]` },
  flipHorizontal: { label: "Flip horizontally", icon: "flipH", shortcut: `${SHIFT}H` },
  flipVertical: { label: "Flip vertically", icon: "flipV", shortcut: `${SHIFT}V` },
  toggleLinearEditor: { label: "Edit points" },
  hyperlink: { label: "Add link…", icon: "link", shortcut: `${MOD}K` },
  linkToElement: { label: "Link to another shape…" },
  duplicateSelection: { label: "Duplicate", icon: "duplicate", shortcut: `${MOD}D` },
  toggleElementLock: { label: "Lock in place", icon: "lock", shortcut: `${MOD}${SHIFT}L` },
  deleteSelectedElements: { label: "Delete", icon: "trash", shortcut: "Del", danger: true },
};

export type MenuState = { top: number; left: number; actions: (EngineAction | "separator")[] } | null;

/**
 * Takes over a context menu the engine opened: keeps the actions that apply here, then
 * closes the engine's own (hidden) menu so it doesn't also react to clicks.
 */
export function takeContextMenu(engine: Engine, menu: NonNullable<AppState["contextMenu"]>): MenuState {
  const appState = engine.api.getAppState();
  const elements = engine.api.getSceneElements();
  const actions: (EngineAction | "separator")[] = [];
  for (const item of menu.items) {
    if (!item || item === "separator") {
      if (actions.length && actions.at(-1) !== "separator") actions.push("separator");
      continue;
    }
    const action = item as unknown as EngineAction;
    if (!LABELS[action.name]) continue;
    if (action.predicate && !action.predicate(elements, appState, engine.app.props, engine.app)) continue;
    actions.push(action);
  }
  while (actions.at(-1) === "separator") actions.pop();
  engine.api.updateScene({ appState: { contextMenu: null } as never });
  return actions.length ? { top: menu.top, left: menu.left, actions } : null;
}

export function ContextMenu({
  state,
  engine,
  selected,
  ui,
  onClose,
}: {
  state: NonNullable<MenuState>;
  engine: Engine;
  selected: readonly ExcalidrawElement[];
  ui: { gridOn: boolean; snapOn: boolean };
  onClose(): void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Keep the menu inside the canvas area, then focus its first item.
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement?.getBoundingClientRect();
    if (!el || !box) return;
    el.style.top = `${Math.max(4, Math.min(state.top, box.height - el.offsetHeight - 4))}px`;
    el.style.left = `${Math.max(4, Math.min(state.left, box.width - el.offsetWidth - 4))}px`;
    el.querySelector<HTMLElement>("[data-item]")?.focus();
  }, [state]);

  useEffect(() => {
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose();
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [onClose]);

  const choose = (action: EngineAction) => {
    onClose();
    engine.app.actionManager.executeAction(action, "contextMenu");
    engine.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>("[data-item]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      onClose();
      engine.focus();
    }
    e.stopPropagation();
  };

  const allLocked = selected.length > 0 && selected.every((el) => el.locked);
  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Actions"
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      style={{ top: state.top, left: state.left }}
      className="rise absolute z-30 min-w-60 rounded-[10px] border border-rule bg-paper p-1.5 text-ink shadow-doc"
    >
      {state.actions.map((a, n) => {
        if (a === "separator") return <div key={`s${n}`} role="separator" className="mx-2 my-1.5 border-t border-rule" />;
        const meta = LABELS[a.name];
        const checked = a.name === "gridMode" ? ui.gridOn : a.name === "objectsSnapMode" ? ui.snapOn : undefined;
        const label = a.name === "toggleElementLock" && allLocked ? "Unlock" : meta.label;
        return (
          <button
            key={a.name}
            type="button"
            data-item
            role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={checked}
            tabIndex={-1}
            onClick={() => choose(a)}
            className={`${menuItemClass(meta.danger)} w-full text-left outline-none hover:bg-paper-2 focus:bg-paper-2 focus-visible:outline-none`}
          >
            <MenuRow label={label} icon={meta.icon} shortcut={meta.shortcut} checked={checked} />
          </button>
        );
      })}
    </div>
  );
}
