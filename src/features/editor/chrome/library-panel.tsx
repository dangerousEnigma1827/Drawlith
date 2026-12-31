"use client";

import { exportToSvg, MIME_TYPES, serializeLibraryAsJSON } from "@excalidraw/excalidraw";
import type { LibraryItem, LibraryItems } from "@excalidraw/excalidraw/types";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { TOAST_MS } from "@/lib/toast";
import { Button, IconButton } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { Tabs } from "@/ui/tabs";
import { useAssets, useLibraryFull } from "../assets";
import { fresh, insertComponent, plainOf, savePicture } from "../components";
import type { Engine } from "../engine";
import { AssetTile } from "./asset-tile";
import { IconsTab } from "./icons-tab";
import { offerUndo } from "./undo-notice";

const LIBRARY_TABS = [
  ["yours", "Yours"],
  ["icons", "Icons"],
  ["templates", "Templates"],
] as const;
export type LibraryTab = (typeof LIBRARY_TABS)[number][0];

/** Read when first opened: the templates and the code that draws them. */
const TemplatesTab = lazy(() => import("./templates-tab"));

/** Things to put on a board: what you saved, icons and templates. */
export function LibraryPanel({
  engine,
  items,
  hasSelection,
  onPointerDone,
  onSaveTemplate,
  tab,
  onTab,
  onClose,
}: {
  engine: Engine;
  items: LibraryItems;
  hasSelection: boolean;
  onPointerDone(): void;
  onSaveTemplate(): void;
  tab: LibraryTab;
  onTab(tab: LibraryTab): void;
  onClose(): void;
}) {
  return (
    <aside
      aria-label="Library"
      className="rise pointer-events-auto flex max-h-full w-[288px] flex-col overflow-hidden rounded-[12px] border border-rule bg-paper text-ink shadow-doc"
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-rule pr-1.5 pl-4">
        <Tabs label="Library" value={tab} onChange={onTab} tabs={LIBRARY_TABS} />
        <IconButton icon="close" label="Close library" size={36} onPress={onClose} />
      </header>
      {tab === "icons" ? (
        <div role="tabpanel" aria-label="Icons" className="flex min-h-0 flex-1 flex-col pt-3">
          <IconsTab engine={engine} onInserted={onPointerDone} />
        </div>
      ) : tab === "templates" ? (
        <div role="tabpanel" aria-label="Templates" className="flex min-h-0 flex-1 flex-col pt-3">
          <Suspense fallback={null}>
            <TemplatesTab engine={engine} onInserted={onPointerDone} onSave={onSaveTemplate} hasSelection={hasSelection} />
          </Suspense>
        </div>
      ) : (
        <Yours engine={engine} items={items} hasSelection={hasSelection} onPointerDone={onPointerDone} />
      )}
    </aside>
  );
}

/** Your components, and shapes kept before there were components. Click to add one, or drag it to a spot. */
function Yours({ engine, items, hasSelection, onPointerDone }: { engine: Engine; items: LibraryItems; hasSelection: boolean; onPointerDone(): void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const components = useAssets("component");
  const full = useLibraryFull();
  const [query, setQuery] = useState("");
  const [failed, setFailed] = useState<string | null>(null);
  const match = (name?: string) => !query.trim() || !!name?.toLowerCase().includes(query.trim().toLowerCase());
  const shown = components.filter((c) => match(c.name));
  const older = items.filter((i) => match(i.name));
  const total = components.length + items.length;
  const upload = async (chosen: File[]) => {
    setFailed(null);
    for (const file of chosen) {
      if (!file.type.startsWith("image/")) {
        void engine.api.updateLibrary({ libraryItems: file, merge: true, openLibraryMenu: false }).catch(() => setFailed(`${file.name} isn't a library file.`));
        continue;
      }
      await savePicture(file).catch((err: unknown) => setFailed(err instanceof Error && /larger/.test(err.message) ? `${file.name}: ${err.message}.` : `${file.name} isn't a picture Drawlith can open.`));
    }
  };

  const insert = (item: LibraryItem) => {
    engine.app.addElementsFromPasteOrLibrary({ elements: item.elements, files: null, position: "center" });
    onPointerDone();
  };
  const remove = (item: LibraryItem) => {
    void engine.api.updateLibrary({ libraryItems: items.filter((i) => i.id !== item.id), merge: false });
    offerUndo(`Removed “${item.name || "library item"}”`, () => void engine.api.updateLibrary({ libraryItems: [item], merge: true }));
  };
  // The library file format has no room for pictures.
  const withoutPictures = components.filter((c) => !c.data.files.length);
  const exportAll = () => {
    const made = withoutPictures.map((c) => ({ id: c.id, status: "unpublished" as const, created: Date.now(), name: c.name, elements: fresh(plainOf(c.data)) as never }));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([serializeLibraryAsJSON([...items, ...made])], { type: MIME_TYPES.excalidrawlib }));
    a.download = "drawlith-library.excalidrawlib";
    a.click();
    URL.revokeObjectURL(a.href);
    const left = components.length - withoutPictures.length;
    if (left) engine.api.setToast({ message: `Exported, without ${left === 1 ? "one component that has a picture" : `${left} components that have pictures`}: a library file has no room for pictures.`, duration: TOAST_MS.error, closable: true });
  };
  return (
    <div role="tabpanel" aria-label="Yours" className="flex min-h-0 flex-1 flex-col pt-3">
      <div className="flex gap-1 pr-2 pb-3 pl-4">
        <Button variant="primary" size="sm" icon="plus" disabled={!hasSelection} onClick={() => engine.run("addToLibrary")}>
          Add selection
        </Button>
        <Button variant="quiet" size="sm" icon="upload" title="Pictures, SVG files or a library file" onClick={() => fileRef.current?.click()}>
          Upload
        </Button>
        {items.length + withoutPictures.length > 0 && (
          <IconButton icon="download" label="Export as a library file" onPress={exportAll} />
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*,.excalidrawlib,application/json"
          multiple
          hidden
          onChange={(e) => {
            const chosen = [...(e.target.files ?? [])];
            e.target.value = "";
            void upload(chosen);
          }}
        />
      </div>

      {(failed || full) && (
        <p role="alert" className="px-4 pb-3 text-[13px] text-danger">
          {failed ?? "Your library is full. New things stay on this device only until you remove some."}
        </p>
      )}
      {total > 8 && (
        <label className="mx-4 mb-3 flex h-9 items-center gap-2 rounded-[8px] border border-rule bg-paper px-2.5 hover:border-rule-strong focus-within:border-(--focus-edge) focus-within:shadow-[0_0_0_3px_var(--focus-halo)]">
          <Icon name="search" size={16} className="shrink-0 text-muted" />
          <input type="search" aria-label="Search your library" placeholder="Search yours" value={query} onChange={(e) => setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent text-[14px] outline-none" />
        </label>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-rule p-4">
        {total === 0 ? (
          <div className="py-4 text-center">
            <svg width="72" height="56" viewBox="0 0 72 56" aria-hidden="true" className="mx-auto">
              <rect x="6" y="10" width="26" height="26" rx="4" fill="var(--paper-2)" stroke="var(--rule)" />
              <circle cx="52" cy="23" r="13" fill="var(--paper-2)" stroke="var(--rule)" />
              <path d="M20 44h32" stroke="var(--rule)" strokeWidth="2" strokeLinecap="round" strokeDasharray="1 5" />
            </svg>
            <p className="mt-3 text-[14px] font-semibold">Nothing saved yet</p>
            <p className="mx-auto mt-1 max-w-56 text-[13px] text-muted">
              Select something on the board and choose Add selection, or upload pictures. They&apos;ll be here on every board, ready to drag in.
            </p>
          </div>
        ) : (
          <>
            <p className="mb-3 text-[13px] text-muted">Click to add to the middle of your view, or drag onto the board.</p>
            {!shown.length && !older.length && <p className="text-[13px]">Nothing of yours is called that.</p>}
            <ul className="grid grid-cols-2 gap-x-2 gap-y-3">
              {shown.map((c) => (
                <AssetTile
                  key={c.id}
                  asset={c}
                  onInsert={() => void insertComponent(engine, c).then(onPointerDone)}
                  onPictures={(files) => engine.api.addFiles(files)}
                />
              ))}
              {older.map((item) => (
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
                    className="block aspect-square w-full cursor-grab rounded-[8px] border border-rule bg-white p-2.5 outline-none hover:border-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                  >
                    <Preview item={item} engine={engine} />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(item)}
                    aria-label={`Remove ${item.name || "library item"} from library`}
                    className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-[6px] bg-paper text-muted opacity-0 shadow-[0_0_0_1px_var(--rule)] group-focus-within:opacity-100 group-hover:opacity-100 hover:text-danger [@media(hover:none)]:opacity-100"
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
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
  return <div ref={ref} aria-hidden="true" className="pointer-events-none size-full" />;
}
