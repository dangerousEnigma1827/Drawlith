"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { useMemo, useState } from "react";
import { Button as AriaButton } from "react-aria-components";
import { IconButton } from "@/ui/button";
import { Icon, type IconName } from "@/ui/icons";
import type { Engine } from "../engine";
import { slidesOf } from "../frames";
import { isHiddenLayer } from "../hidden";
import { LayersList } from "./layers-panel";
import { isNoteDecoration, isNoteSheet } from "../sticky-note";

type Item = { id: string; kind: string; icon: IconName; text: string; y: number; x: number; frame: string | null };

const KIND: Record<string, [string, IconName]> = {
  rectangle: ["Box", "rectangle"],
  diamond: ["Diamond", "diamond"],
  ellipse: ["Ellipse", "ellipse"],
  arrow: ["Arrow label", "arrow"],
  text: ["Text", "text"],
};

/** Everything written on the board, in reading order and by frame: a way to read, find and jump to it without the canvas. */
export function outlineOf(elements: readonly ExcalidrawElement[]) {
  const live = elements.filter((e) => !e.isDeleted && !isHiddenLayer(e));
  const byId = new Map(live.map((e) => [e.id, e]));
  const frames = slidesOf(live);
  const items: Item[] = [];
  for (const e of live) {
    if (e.type !== "text" || isNoteDecoration(e)) continue;
    const container = e.containerId ? byId.get(e.containerId) : undefined;
    const owner = container ?? e;
    const text = e.text.trim();
    if (!text) continue;
    const [kind, icon] = container
      ? isNoteSheet(container)
        ? ["Note", "note" as IconName]
        : (container.customData as { drawlithTextBox?: boolean } | undefined)?.drawlithTextBox
          ? ["Text box", "textbox" as IconName]
          : (KIND[container.type] ?? ["Shape", "shapes" as IconName])
      : KIND.text;
    items.push({ id: owner.id, kind, icon, text, x: owner.x, y: owner.y, frame: owner.frameId });
  }
  items.sort((a, b) => a.y - b.y || a.x - b.x);
  const groups = [
    ...frames.map((f) => ({ id: f.id, name: f.name || "Frame", items: items.filter((i) => i.frame === f.id) })),
    { id: null as string | null, name: frames.length ? "Outside frames" : "On the board", items: items.filter((i) => !i.frame || !byId.has(i.frame)) },
  ].filter((g) => g.items.length || g.id);
  return groups;
}

export type LeftTab = "outline" | "layers";

/** The left panel: what is written on the board, or everything on it as layers. */
export function OutlinePanel({
  elements,
  tab,
  onTab,
  engine,
  selected,
  canEdit,
  onGo,
  onClose,
}: {
  elements: readonly ExcalidrawElement[];
  tab: LeftTab;
  onTab(tab: LeftTab): void;
  engine: Engine | null;
  selected: readonly ExcalidrawElement[];
  canEdit: boolean;
  onGo(id: string): void;
  onClose(): void;
}) {
  const [q, setQ] = useState("");
  const groups = useMemo(() => outlineOf(elements), [elements]);
  const query = q.trim().toLowerCase();
  const shown = groups
    .map((g) => ({ ...g, items: query ? g.items.filter((i) => i.text.toLowerCase().includes(query)) : g.items }))
    .filter((g) => g.items.length || (!query && g.id));
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  return (
    <aside aria-label="Outline" className="rise pointer-events-auto flex max-h-full w-[300px] flex-col overflow-hidden rounded-[12px] border border-rule bg-paper text-ink shadow-doc">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-rule pr-1.5 pl-4">
        <div role="tablist" aria-label="Left panel" className="-ml-2 flex flex-1 self-stretch">
          {(["outline", "layers"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              id={`left-tab-${t}`}
              aria-selected={tab === t}
              aria-controls="left-tab-panel"
              tabIndex={tab === t ? 0 : -1}
              onClick={() => onTab(t)}
              onKeyDown={(e) => {
                if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                const other = t === "outline" ? "layers" : "outline";
                onTab(other);
                document.getElementById(`left-tab-${other}`)?.focus();
              }}
              className={`relative rounded-[8px] px-2 text-[15px] font-semibold outline-none focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-cobalt ${
                tab === t ? "after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-cobalt" : "text-muted hover:text-ink"
              }`}
            >
              {t === "outline" ? "Outline" : "Layers"}
            </button>
          ))}
        </div>
        <IconButton icon="close" label="Close outline" size={36} onPress={onClose} />
      </header>
      <div className="shrink-0 p-3 pb-1">
        <label className="relative block">
          <span className="sr-only">{tab === "layers" ? "Filter the layers" : "Filter the outline"}</span>
          <Icon name="search" size={16} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter"
            className="field h-9 w-full rounded-[8px] pr-2 pl-8 text-[14px]"
          />
        </label>
      </div>
      {tab === "layers" && (
        <div id="left-tab-panel" role="tabpanel" aria-labelledby="left-tab-layers" className="flex min-h-0 flex-1 flex-col pt-1">
          {engine && <LayersList engine={engine} selected={selected} query={q} canEdit={canEdit} />}
        </div>
      )}
      {tab === "outline" && <nav id="left-tab-panel" aria-label="Board contents" className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {total === 0 && <p className="px-2 py-6 text-[14px] text-muted">Text you write on the board (notes, text boxes, labels) is listed here, in reading order.</p>}
        {total > 0 && shown.every((g) => !g.items.length) && <p className="px-2 py-6 text-[14px] text-muted">Nothing matches “{q.trim()}”.</p>}
        {shown.map((g) => (
          <section key={g.id ?? "loose"} className="mt-2">
            {g.id ? (
              <AriaButton
                onPress={() => onGo(g.id!)}
                className="flex h-9 w-full items-center gap-2 rounded-[8px] px-2 text-left text-[13px] font-semibold text-muted outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-2 data-[hovered]:text-ink"
              >
                <Icon name="frame" size={16} />
                <span className="truncate">{g.name}</span>
              </AriaButton>
            ) : (
              <h3 className="flex h-9 items-center px-2 text-[13px] font-semibold text-muted">{g.name}</h3>
            )}
            <ul>
              {g.items.map((i) => (
                <li key={i.id}>
                  <AriaButton
                    onPress={() => onGo(i.id)}
                    aria-label={`${i.kind}: ${i.text}`}
                    className="flex w-full items-start gap-2.5 rounded-[8px] px-2 py-2 text-left outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-2"
                  >
                    <Icon name={i.icon} size={16} className="mt-0.5 shrink-0 text-muted" />
                    <span className="line-clamp-2 text-[14px] leading-5 whitespace-pre-line">{i.text}</span>
                  </AriaButton>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>}
    </aside>
  );
}
