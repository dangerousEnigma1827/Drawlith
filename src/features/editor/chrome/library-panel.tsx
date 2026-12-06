"use client";

import { exportToSvg, MIME_TYPES, serializeLibraryAsJSON } from "@excalidraw/excalidraw";
import type { LibraryItem, LibraryItems } from "@excalidraw/excalidraw/types";
import { useEffect, useRef } from "react";
import { Button } from "@/ui/button";
import { Icon } from "@/ui/icons";
import type { Engine } from "../engine";

/** Your reusable shapes. Click to drop one in the middle of the view, or drag it to a spot. */
export function LibraryPanel({
  engine,
  items,
  hasSelection,
  onPointerDone,
}: {
  engine: Engine;
  items: LibraryItems;
  hasSelection: boolean;
  onPointerDone(): void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);

  const insert = (item: LibraryItem) => {
    engine.app.addElementsFromPasteOrLibrary({ elements: item.elements, files: null, position: "center" });
    onPointerDone();
  };
  const remove = (item: LibraryItem) =>
    void engine.api.updateLibrary({ libraryItems: items.filter((i) => i.id !== item.id), merge: false });
  const exportAll = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([serializeLibraryAsJSON(items)], { type: MIME_TYPES.excalidrawlib }));
    a.download = "drawlith-library.excalidrawlib";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        <Button variant="outline" size="sm" icon="plus" disabled={!hasSelection} onClick={() => engine.run("addToLibrary")}>
          Add selection
        </Button>
        <Button variant="quiet" size="sm" icon="upload" onClick={() => fileRef.current?.click()}>
          Import
        </Button>
        {items.length > 0 && (
          <Button variant="quiet" size="sm" icon="download" onClick={exportAll}>
            Export
          </Button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept=".excalidrawlib,application/json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void engine.api.updateLibrary({ libraryItems: file, merge: true, openLibraryMenu: false });
          }}
        />
      </div>

      {items.length === 0 ? (
        <p className="text-[13px] leading-5 text-muted">
          Keep shapes you reuse here. Select them on the board and choose <span className="font-medium text-ink">Add selection</span>, or
          import a .excalidrawlib file.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-2">
          {items.map((item) => (
            <li key={item.id} className="group relative">
              <button
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(MIME_TYPES.excalidrawlib, serializeLibraryAsJSON([item]));
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => insert(item)}
                aria-label={`Insert ${item.name || "library item"}`}
                className="block aspect-square w-full border border-rule bg-plate p-2 hover:border-ink"
              >
                <Preview item={item} engine={engine} />
              </button>
              <button
                type="button"
                onClick={() => remove(item)}
                aria-label={`Remove ${item.name || "library item"} from library`}
                className="absolute top-1 right-1 grid size-6 place-items-center rounded-[3px] bg-plate text-muted opacity-0 shadow-[0_0_0_1px_var(--rule)] group-focus-within:opacity-100 group-hover:opacity-100 hover:text-danger"
              >
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const previews = new Map<string, SVGSVGElement>();

/** Rendered once per item and kept: library items never change in place. */
function Preview({ item, engine }: { item: LibraryItem; engine: Engine }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    const show = (svg: SVGSVGElement) => {
      if (!live || !ref.current) return;
      svg.setAttribute("width", "100%");
      svg.setAttribute("height", "100%");
      ref.current.replaceChildren(svg.cloneNode(true));
    };
    const cached = previews.get(item.id);
    if (cached) show(cached);
    else
      void exportToSvg({
        elements: item.elements,
        appState: { exportBackground: false, viewBackgroundColor: "transparent" },
        files: engine.api.getFiles(),
        exportPadding: 4,
      }).then((svg: SVGSVGElement) => {
        previews.set(item.id, svg);
        show(svg);
      });
    return () => {
      live = false;
    };
  }, [item, engine]);
  return <div ref={ref} aria-hidden="true" className="pointer-events-none size-full dark:invert dark:hue-rotate-180" />;
}
