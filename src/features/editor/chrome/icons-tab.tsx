"use client";

import { MIME_TYPES, serializeLibraryAsJSON } from "@excalidraw/excalidraw";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Button } from "@/ui/button";
import { Icon } from "@/ui/icons";
import type { Engine } from "../engine";
import { findIcons, iconElements, loadIcons, type IconShape } from "../icons-library";

/** Searchable icons. Click for the middle of the view, or drag one to its place. */
export function IconsTab({ engine, onInserted }: { engine: Engine; onInserted(): void }) {
  const [icons, setIcons] = useState<readonly IconShape[] | "failed" | null>(null);
  const [query, setQuery] = useState("");
  const q = useDeferredValue(query);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    loadIcons().then(
      (list) => live && setIcons(list),
      () => live && setIcons("failed"),
    );
    return () => void (live = false);
  }, [attempt]);
  const found = useMemo(() => (Array.isArray(icons) ? findIcons(icons, q) : []), [icons, q]);
  const elements = (icon: IconShape) => iconElements(icon, 72, engine.api.getAppState().currentItemStrokeColor);

  return (
    <>
      <label className="mx-4 mb-3 flex h-9 items-center gap-2 rounded-[8px] border border-rule bg-paper px-2.5 hover:border-rule-strong focus-within:border-(--focus-edge) focus-within:shadow-[0_0_0_3px_var(--focus-halo)]">
        <Icon name="search" size={16} className="shrink-0 text-muted" />
        <span className="sr-only">Search icons</span>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search icons" className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted" />
      </label>
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-rule px-3 py-3">
        {icons === "failed" ? (
          <div className="py-6 text-center text-[14px] text-muted">
            <p>Icons couldn&apos;t be loaded. They need a connection the first time.</p>
            <Button variant="quiet" size="sm" className="mt-3" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          </div>
        ) : icons && !found.length ? (
          <p className="px-1 py-6 text-center text-[14px] text-muted">No icon matches “{q.trim()}”. Try a simpler word.</p>
        ) : (
          <ul aria-busy={!icons} className="grid grid-cols-6 gap-0.5">
            {found.map((icon) => (
              <li key={icon[0]}>
                <button
                  type="button"
                  draggable
                  title={icon[0].replace(/-/g, " ")}
                  aria-label={`Add icon ${icon[0].replace(/-/g, " ")}`}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(MIME_TYPES.excalidrawlib, serializeLibraryAsJSON([{ id: icon[0], status: "unpublished", created: 0, elements: elements(icon) as never }]));
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  onClick={() => {
                    engine.app.addElementsFromPasteOrLibrary({ elements: elements(icon), files: null, position: "center" });
                    onInserted();
                  }}
                  className="grid aspect-square w-full place-items-center rounded-[8px] outline-none hover:bg-paper-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cobalt"
                >
                  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={icon[2]} />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )}
        {q.trim() === "" && found.length > 0 && <p className="px-1 pt-3 text-[13px] text-muted">Search for thousands more. Icons are drawn as lines, so you can recolour them like any shape.</p>}
      </div>
    </>
  );
}
