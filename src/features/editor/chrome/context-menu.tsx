"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState } from "@excalidraw/excalidraw/types";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/ui/icons";
import { MenuRow, menuItemClass } from "@/ui/menu";
import type { IconName } from "@/ui/icons";
import { capsOf, permits } from "../capabilities";
import type { Engine, EngineAction } from "../engine";
import { ACTIONS, type Action, type ActionName } from "./actions";

/** The engine's context actions that are offered; the rest are not. */
const OFFERED = new Set<string>([
  "cut",
  "copy",
  "paste",
  "copyAsPng",
  "selectAll",
  "unlockAllElements",
  "gridMode",
  "objectsSnapMode",
  "selectAllElementsInFrame",
  "removeAllElementsFromFrame",
  "wrapSelectionInFrame",
  "cropEditor",
  "copyStyles",
  "pasteStyles",
  "group",
  "ungroup",
  "autoResize",
  "unbindText",
  "bindText",
  "wrapTextInContainer",
  "addToLibrary",
  "sendBackward",
  "bringForward",
  "sendToBack",
  "bringToFront",
  "flipHorizontal",
  "flipVertical",
  "toggleLinearEditor",
  "hyperlink",
  "linkToElement",
  "duplicateSelection",
  "toggleElementLock",
  "deleteSelectedElements",
] satisfies ActionName[]);
const wordsFor = (name: string): Action => ACTIONS[name as ActionName];

/** Less-used actions sit one level down, so the menu stays short enough for a laptop screen. */
const GROUPS: { name: string; icon?: IconName; members: string[] }[] = [
  { name: "Text", icon: "text", members: ["autoResize", "bindText", "unbindText", "wrapTextInContainer"] },
  { name: "Style", icon: "palette", members: ["copyStyles", "pasteStyles"] },
  { name: "Frame", icon: "frame", members: ["wrapSelectionInFrame", "selectAllElementsInFrame", "removeAllElementsFromFrame"] },
  { name: "Arrange", icon: "front", members: ["bringToFront", "bringForward", "sendBackward", "sendToBack", "flipHorizontal", "flipVertical"] },
  { name: "Link", icon: "link", members: ["hyperlink", "linkToElement"] },
];
const groupOf = (name: string) => GROUPS.find((g) => g.members.includes(name));

type Group = { group: string; icon?: IconName; actions: EngineAction[] };
type Entry = EngineAction | Group | "separator";
export type MenuState = { top: number; left: number; actions: Entry[] } | null;

/**
 * Takes over a context menu the engine opened: keeps the actions that apply here, then
 * closes the engine's own (hidden) menu so it doesn't also react to clicks.
 */
export function takeContextMenu(engine: Engine, menu: NonNullable<AppState["contextMenu"]>): MenuState {
  const appState = engine.api.getAppState();
  const elements = engine.api.getSceneElements();
  const ids = appState.selectedElementIds;
  const caps = capsOf(elements.filter((e) => ids[e.id]), new Map(elements.map((e) => [e.id, e])), appState.editingGroupId);
  const actions: Entry[] = [];
  const groups = new Map<string, Group>();
  for (const item of menu.items) {
    if (!item || item === "separator") {
      if (actions.length && actions.at(-1) !== "separator") actions.push("separator");
      continue;
    }
    const action = item as unknown as EngineAction;
    if (!OFFERED.has(action.name) || !permits(caps, action.name)) continue;
    if (action.predicate && !action.predicate(elements, appState, engine.app.props, engine.app)) continue;
    const g = groupOf(action.name);
    if (!g) actions.push(action);
    else if (groups.has(g.name)) groups.get(g.name)!.actions.push(action);
    else {
      const entry: Group = { group: g.name, icon: g.icon, actions: [action] };
      groups.set(g.name, entry);
      actions.push(entry);
    }
  }
  // A group of one is just that action.
  const flat = actions.map((a) => (typeof a === "object" && "group" in a && a.actions.length === 1 ? a.actions[0] : a));
  while (flat.at(-1) === "separator") flat.pop();
  engine.api.updateScene({ appState: { contextMenu: null } as never });
  return flat.length ? { top: menu.top, left: menu.left, actions: flat } : null;
}

const PANEL = "rise absolute z-40 min-w-60 overflow-y-auto overscroll-contain rounded-[12px] border border-rule bg-paper p-1 text-ink shadow-doc";
const ITEM = `${menuItemClass()} w-full text-left hover:bg-paper-2 focus:bg-paper-2 `;

/** Places a menu at (x, y) inside `box`: flipped up or left where it would not fit, never taller than the box. */
function place(el: HTMLElement, box: DOMRect, x: number, y: number, flipX?: number) {
  el.style.maxHeight = `${box.height - 8}px`;
  const h = el.offsetHeight;
  const w = el.offsetWidth;
  const top = y + h > box.height - 4 && y - h >= 4 ? y - h : y;
  const left = x + w > box.width - 4 ? (flipX !== undefined ? flipX - w : box.width - w - 4) : x;
  el.style.top = `${Math.max(4, Math.min(top, box.height - h - 4))}px`;
  el.style.left = `${Math.max(4, left)}px`;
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
  const sub = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<{ group: Group; top: number; right: number; left: number; focus: boolean } | null>(null);

  // Keep the menu inside the canvas area, then focus its first item.
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement?.getBoundingClientRect();
    if (!el || !box) return;
    place(el, box, state.left, state.top);
    el.querySelector<HTMLElement>("[data-item]")?.focus();
  }, [state]);

  // A submenu opens beside its row: to the right, or to the left where there is no room.
  useLayoutEffect(() => {
    const el = sub.current;
    const box = ref.current?.parentElement?.getBoundingClientRect();
    if (!el || !box || !open) return;
    place(el, box, open.right - 4, open.top - 5, open.left + 4);
    if (open.focus) el.querySelector<HTMLElement>("[data-item]")?.focus();
  }, [open]);

  useEffect(() => {
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && !sub.current?.contains(e.target as Node) && onClose();
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [onClose]);

  const choose = (action: EngineAction) => {
    onClose();
    engine.run(action.name, undefined, "contextMenu");
    engine.focus();
  };
  const openGroup = (group: Group, row: HTMLElement, focus: boolean) => {
    const r = row.getBoundingClientRect();
    const box = ref.current!.parentElement!.getBoundingClientRect();
    setOpen({ group, top: r.top - box.top, right: r.right - box.left, left: r.left - box.left, focus });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const inSub = !!sub.current?.contains(document.activeElement);
    const items = [...((inSub ? sub.current : ref.current)?.querySelectorAll<HTMLElement>("[data-item]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      // Focusing scrolls the item into view when the menu scrolls.
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      (e.key === "Home" ? items[0] : items.at(-1))?.focus();
    } else if (e.key === "ArrowRight" && !inSub) {
      const row = document.activeElement as HTMLElement;
      const g = state.actions.find((a) => typeof a === "object" && "group" in a && a.group === row.dataset.group) as Group | undefined;
      if (g) {
        e.preventDefault();
        openGroup(g, row, true);
      }
    } else if ((e.key === "ArrowLeft" || e.key === "Escape") && inSub) {
      e.preventDefault();
      const name = open?.group.group;
      setOpen(null);
      ref.current?.querySelector<HTMLElement>(`[data-group="${name}"]`)?.focus();
    } else if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      onClose();
      engine.focus();
    }
    e.stopPropagation();
  };

  const allLocked = selected.length > 0 && selected.every((el) => el.locked);
  const row = (a: EngineAction, top = true) => {
    const meta = wordsFor(a.name);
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
        onPointerEnter={top && open ? () => setOpen(null) : undefined}
        className={`${menuItemClass(meta.danger)} ${ITEM.slice(menuItemClass().length)}`}
      >
        <MenuRow label={label} icon={meta.icon} shortcut={meta.shortcut} checked={checked} />
      </button>
    );
  };
  return (
    <>
      <div ref={ref} role="menu" aria-label="Actions" onKeyDown={onKeyDown} onContextMenu={(e) => e.preventDefault()} style={{ top: state.top, left: state.left }} className={PANEL}>
        {state.actions.map((a, n) => {
          if (a === "separator") return <div key={`s${n}`} role="separator" className="mx-2 my-1.5 border-t border-rule" />;
          if ("group" in a)
            return (
              <button
                key={a.group}
                type="button"
                data-item
                data-group={a.group}
                role="menuitem"
                aria-haspopup="menu"
                aria-expanded={open?.group.group === a.group}
                tabIndex={-1}
                onClick={(e) => openGroup(a, e.currentTarget, e.detail === 0)}
                onPointerEnter={(e) => openGroup(a, e.currentTarget, false)}
                className={`${ITEM} ${open?.group.group === a.group ? "bg-paper-2" : ""}`}
              >
                <MenuRow label={a.group} icon={a.icon} />
                <Icon name="next" size={16} className="text-muted" />
              </button>
            );
          return row(a);
        })}
      </div>
      {open && (
        <div ref={sub} role="menu" aria-label={open.group.group} onKeyDown={onKeyDown} onContextMenu={(e) => e.preventDefault()} className={PANEL}>
          {open.group.actions.map((a) => row(a, false))}
        </div>
      )}
    </>
  );
}
