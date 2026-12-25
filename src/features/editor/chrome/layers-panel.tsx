"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { useEffect, useMemo, useRef, useState } from "react";
import { InlineRename } from "@/ui/inline-rename";
import { Icon } from "@/ui/icons";
import type { Engine } from "../engine";
import { hideLayer, layersOf, lockLayer, moveLayer, renameLayer, selectLayers, type Layer } from "../layers";
import { ALT } from "./keys";

const ROW = 36;
const ROWS_AROUND = 8;

/** The board's elements, read again shortly after anything on it changes. */
function useBoardElements({ api, app }: Engine) {
  const [elements, setElements] = useState<readonly ExcalidrawElement[]>(() => api.getSceneElementsIncludingDeleted());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let seen = app.scene.getSceneNonce();
    const off = api.onChange(() => {
      const now = app.scene.getSceneNonce();
      if (now === seen) return;
      seen = now;
      // Elements change in place, so a new list is what tells React to look again.
      timer ??= setTimeout(() => {
        timer = undefined;
        setElements([...api.getSceneElementsIncludingDeleted()]);
      }, 100);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [api, app]);
  return elements;
}

type Row = Layer & { depth: number; open: boolean; /** Something above it is hidden, so it is too. */ under: boolean };
type Drop = { target: Layer; above: boolean };

/**
 * Everything on the board as rows, topmost first. Click selects, double-click or F2 renames, drag or
 * Alt+arrows reorder among neighbours. Only the rows in view are drawn, so large boards stay quick.
 */
export function LayersList({ engine, selected, query, canEdit }: { engine: Engine; selected: readonly ExcalidrawElement[]; query: string; canEdit: boolean }) {
  const elements = useBoardElements(engine);
  const layers = useMemo(() => layersOf(elements), [elements]);
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [focus, setFocus] = useState<string | null>(null);
  /** How often F2 was pressed on each row: a new count starts renaming it. */
  const [renames, setRenames] = useState<ReadonlyMap<string, number>>(new Map());
  const [view, setView] = useState({ top: 0, height: 600 });
  const [drag, setDrag] = useState<{ id: string; drop: Drop | null } | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; row: Row } | null>(null);
  const dragged = useRef(false);

  const chosen = useMemo(() => new Set(selected.map((e) => e.id)), [selected]);
  const q = query.trim().toLowerCase();
  const rows = useMemo(() => {
    const out: Row[] = [];
    const walk = (ls: readonly Layer[], depth: number, under: boolean) => {
      for (const l of ls) {
        const holds = l.children.length > 0 && l.children.some((c) => c.ids.some((id) => chosen.has(id)));
        const open = q !== "" || (toggled.get(l.id) ?? (l.kind === "frame" || holds));
        if (!q || l.name.toLowerCase().includes(q)) out.push({ ...l, depth: q ? 0 : depth, open: l.children.length > 0 && open, under });
        if (open) walk(l.children, depth + 1, under || l.hidden);
      }
    };
    walk(layers, 0, false);
    return out;
  }, [layers, toggled, chosen, q]);
  const isOn = (r: Row) => (r.kind === "frame" ? chosen.has(r.id) : r.ids.some((id) => chosen.has(id)) && r.ids.every((id) => chosen.has(id) || elements.find((e) => e.id === id)?.type === "text"));
  const current = rows.find((r) => r.id === focus) ?? rows[0];

  // Something picked on the board is brought into view here.
  const firstChosen = selected[0]?.id;
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const i = firstChosen ? rows.findIndex((r) => r.id === firstChosen || (r.kind === "group" && !r.open && r.ids.includes(firstChosen))) : -1;
    if (i >= 0 && (i * ROW < el.scrollTop || (i + 1) * ROW > el.scrollTop + el.clientHeight)) el.scrollTop = i * ROW - el.clientHeight / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the selection changes, not when the rows do
  }, [firstChosen]);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setView((v) => ({ ...v, height: el.clientHeight })));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const goTo = (i: number) => {
    const r = rows[Math.max(0, Math.min(rows.length - 1, i))];
    const el = list.current;
    if (!r || !el) return;
    setFocus(r.id);
    const at = rows.indexOf(r) * ROW;
    if (at < el.scrollTop) el.scrollTop = at;
    else if (at + ROW > el.scrollTop + el.clientHeight) el.scrollTop = at + ROW - el.clientHeight;
    requestAnimationFrame(() => requestAnimationFrame(() => el.querySelector<HTMLElement>(`[data-layer="${CSS.escape(r.id)}"]`)?.focus()));
  };
  const siblings = (r: Layer) => {
    const find = (ls: readonly Layer[]): readonly Layer[] | null => (ls.some((l) => l.id === r.id) ? ls : (ls.map((l) => find(l.children)).find(Boolean) ?? null));
    return find(layers) ?? [];
  };
  const select = (r: Row, add: boolean) => {
    if (r.hidden || r.under) return;
    const on = add ? rows.filter((o) => o.id !== r.id && o.parent === r.parent && isOn(o)) : [];
    selectLayers(engine, add && isOn(r) ? on : [...on, r]);
    // Bring it into view on the board when it is out of sight.
    const { api } = engine;
    const s = api.getAppState();
    const els = api.getSceneElements().filter((e) => r.ids.includes(e.id));
    const z = s.zoom.value;
    const seen = els.some((e) => (e.x + e.width + s.scrollX) * z > 0 && (e.x + s.scrollX) * z < s.width && (e.y + e.height + s.scrollY) * z > 0 && (e.y + s.scrollY) * z < s.height);
    if (!seen && els.length) api.scrollToContent(els, { animate: true, duration: 250 });
  };

  /** The neighbour the pointer is over, and which side of it. */
  const dropAt = (row: Row, y: number): Drop | null => {
    const el = list.current!;
    const at = y - el.getBoundingClientRect().top + el.scrollTop;
    const near = siblings(row).filter((l) => l.id !== row.id);
    const spans = near.map((l) => {
      const first = rows.findIndex((r) => r.id === l.id);
      let last = first;
      while (rows[last + 1] && rows[last + 1].depth > rows[first].depth) last++;
      return { l, top: first * ROW, bottom: (last + 1) * ROW };
    });
    const over = spans.find((s) => at >= s.top && at < s.bottom);
    if (over) return { target: over.l, above: at < (over.top + over.bottom) / 2 };
    if (spans.length && at >= spans.at(-1)!.bottom) return { target: spans.at(-1)!.l, above: false };
    if (spans.length && at < spans[0].top) return { target: spans[0].l, above: true };
    return null;
  };

  const first = Math.max(0, Math.floor(view.top / ROW) - ROWS_AROUND);
  const last = Math.min(rows.length, Math.ceil((view.top + view.height) / ROW) + ROWS_AROUND);
  const line = (() => {
    if (!drag?.drop) return null;
    const i = rows.findIndex((r) => r.id === drag.drop!.target.id);
    if (i < 0) return null;
    let end = i;
    while (rows[end + 1] && rows[end + 1].depth > rows[i].depth) end++;
    return { top: (drag.drop.above ? i : end + 1) * ROW - 1, left: 8 + rows[i].depth * 16 };
  })();

  if (!layers.length) return <p className="min-h-0 flex-1 px-4 py-6 text-[14px] text-muted">Everything you draw is listed here, topmost first, to reorder, name, hide or lock.</p>;
  if (!rows.length) return <p className="min-h-0 flex-1 px-4 py-6 text-[14px] text-muted">Nothing matches “{query.trim()}”.</p>;
  return (
    <div
      ref={list}
      role="tree"
      aria-label="Layers, topmost first"
      aria-multiselectable="true"
      className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain"
      onScroll={(e) => setView({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s || (!drag && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 5)) return;
        if (!drag) list.current!.setPointerCapture(e.pointerId);
        dragged.current = true;
        const box = list.current!.getBoundingClientRect();
        if (e.clientY < box.top + 24) list.current!.scrollTop -= 12;
        else if (e.clientY > box.bottom - 24) list.current!.scrollTop += 12;
        setDrag({ id: s.row.id, drop: dropAt(s.row, e.clientY) });
      }}
      onPointerUp={() => {
        if (drag?.drop && start.current) moveLayer(engine, start.current.row, drag.drop.target, drag.drop.above);
        start.current = null;
        setDrag(null);
      }}
      onPointerCancel={() => {
        start.current = null;
        setDrag(null);
      }}
    >
      <div style={{ height: rows.length * ROW + 8 }} className="relative">
        {rows.slice(first, last).map((r, n) => {
          const i = first + n;
          const on = isOn(r);
          const gone = r.hidden || r.under;
          return (
            <div
              key={r.id}
              data-layer={r.id}
              role="treeitem"
              aria-level={r.depth + 1}
              aria-selected={on}
              aria-expanded={r.children.length ? r.open : undefined}
              aria-label={`${r.name}${gone ? ", hidden" : ""}${r.locked ? ", locked" : ""}`}
              tabIndex={current?.id === r.id ? 0 : -1}
              style={{ top: i * ROW, height: ROW, paddingLeft: 4 + r.depth * 16 }}
              className={`group absolute inset-x-1.5 flex cursor-default items-center gap-1.5 rounded-[8px] pr-1 text-[14px] outline-none select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cobalt ${
                on ? "bg-cobalt/12 font-medium" : "hover:bg-paper-2"
              } ${drag?.id === r.id ? "opacity-40" : ""}`}
              onPointerDown={(e) => {
                dragged.current = false;
                // On a touch screen a drag scrolls the list; the arrange buttons reorder there.
                if (e.button === 0 && e.pointerType !== "touch" && canEdit && !q && !(e.target as HTMLElement).closest("button, input")) start.current = { x: e.clientX, y: e.clientY, row: r };
              }}
              onClick={(e) => {
                if (dragged.current || (e.target as HTMLElement).closest("button, input")) return;
                setFocus(r.id);
                select(r, e.shiftKey || e.ctrlKey || e.metaKey);
              }}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                const near = siblings(r);
                const at = near.findIndex((l) => l.id === r.id);
                if (canEdit && e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                  const target = near[at + (e.key === "ArrowUp" ? -1 : 1)];
                  if (target) moveLayer(engine, r, target, e.key === "ArrowUp");
                } else if (e.altKey || e.ctrlKey || e.metaKey) return;
                else if (e.key === "ArrowDown") goTo(i + 1);
                else if (e.key === "ArrowUp") goTo(i - 1);
                else if (e.key === "Home") goTo(0);
                else if (e.key === "End") goTo(rows.length - 1);
                else if (e.key === "ArrowRight") {
                  if (r.children.length && !r.open) setToggled(new Map(toggled).set(r.id, true));
                  else if (r.open) goTo(i + 1);
                } else if (e.key === "ArrowLeft") {
                  if (r.open) setToggled(new Map(toggled).set(r.id, false));
                  else if (r.parent) goTo(rows.findIndex((o) => o.id === r.parent));
                } else if (e.key === "Enter" || e.key === " ") select(r, e.shiftKey);
                else if (e.key === "F2" && canEdit) setRenames(new Map(renames).set(r.id, (renames.get(r.id) ?? 0) + 1));
                else return;
                e.preventDefault();
                e.stopPropagation();
              }}
            >
              <button
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                className={`grid size-5 shrink-0 place-items-center rounded-[5px] text-muted hover:text-ink ${r.children.length ? "" : "invisible"}`}
                onClick={() => setToggled(new Map(toggled).set(r.id, !r.open))}
              >
                <Icon name="down" size={14} className={`transition-transform motion-reduce:transition-none ${r.open ? "" : "-rotate-90"}`} />
              </button>
              <Icon name={r.icon} size={16} className={`shrink-0 ${on ? "text-cobalt" : "text-muted"} ${gone ? "opacity-50" : ""}`} />
              <InlineRename
                value={r.name}
                label={`Name of ${r.name}`}
                canRename={canEdit}
                request={renames.get(r.id) ?? 0}
                onCommit={(name) => renameLayer(engine, r, name)}
                className={`min-w-0 flex-1 truncate ${gone ? "text-muted line-through decoration-1" : ""}`}
                inputClassName="min-w-0 flex-1"
              />
              {canEdit && (
                <span className="flex shrink-0">
                  {r.canHide && !r.under && (
                    <RowButton icon={r.hidden ? "eyeOff" : "eye"} on={r.hidden} label={r.hidden ? `Show ${r.name}` : `Hide ${r.name}`} title={r.hidden ? "Show" : "Hide for everyone, here and in exports"} tab={current?.id === r.id} onPress={() => hideLayer(engine, r, !r.hidden)} />
                  )}
                  <RowButton icon={r.locked ? "lock" : "unlock"} on={r.locked} label={r.locked ? `Unlock ${r.name}` : `Lock ${r.name}`} title={r.locked ? "Unlock" : "Lock in place"} tab={current?.id === r.id} onPress={() => lockLayer(engine, r, !r.locked)} />
                </span>
              )}
            </div>
          );
        })}
        {line && <span aria-hidden="true" className="pointer-events-none absolute right-2 h-0.5 rounded-full bg-cobalt" style={line} />}
      </div>
      <p className="sr-only">Arrow keys move through the list. {ALT}Up and {ALT}Down reorder. F2 renames.</p>
    </div>
  );
}

function RowButton({ icon, on, label, title, tab, onPress }: { icon: "eye" | "eyeOff" | "lock" | "unlock"; on: boolean; label: string; title: string; tab: boolean; onPress(): void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      tabIndex={tab ? 0 : -1}
      onClick={onPress}
      className={`grid size-7 place-items-center rounded-[6px] outline-none hover:bg-paper-3 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-cobalt ${
        on ? "text-ink" : "text-muted opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
      }`}
    >
      <Icon name={icon} size={16} />
    </button>
  );
}
