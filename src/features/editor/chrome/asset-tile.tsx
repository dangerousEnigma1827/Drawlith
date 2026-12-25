"use client";

import { exportToSvg, MIME_TYPES, serializeLibraryAsJSON } from "@excalidraw/excalidraw";
import type { BinaryFileData } from "@excalidraw/excalidraw/types";
import { useEffect, useRef, useState } from "react";
import { flattenRichBlocks } from "@/features/docs/rich-flatten";
import { Icon } from "@/ui/icons";
import { InlineRename } from "@/ui/inline-rename";
import { assetFiles, putAsset, removeAsset, type Asset } from "../assets";
import { usesOf } from "../components";

/** A component or template of yours: click to add it, drag a component to its place, double-click its name to change it. */
export function AssetTile({ asset, wide = false, onInsert, onPictures }: { asset: Asset<"component"> | Asset<"template">; wide?: boolean; onInsert(): void; /** The pictures in something dropped on the board. */ onPictures?(files: BinaryFileData[]): void }) {
  const [renaming, setRenaming] = useState(0);
  const holder = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let live = true;
    // Not off screen: a full library would draw everything at once.
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      void draw(asset).then(
        (svg) => {
          if (!live || !holder.current) return;
          const copy = svg.cloneNode(true) as SVGSVGElement;
          copy.setAttribute("width", "100%");
          copy.setAttribute("height", "100%");
          holder.current.replaceChildren(copy);
        },
        () => {},
      );
    });
    if (holder.current) seen.observe(holder.current);
    return () => {
      live = false;
      seen.disconnect();
    };
  }, [asset]);
  const act = "grid size-7 place-items-center rounded-[6px] bg-paper text-muted shadow-[0_0_0_1px_var(--rule)] outline-none focus-visible:outline-2 focus-visible:outline-cobalt";
  return (
    <li className="group relative min-w-0">
      <button
        type="button"
        draggable={asset.kind === "component"}
        onDragStart={(e) => {
          if (asset.kind !== "component") return;
          e.dataTransfer.setData(MIME_TYPES.excalidrawlib, serializeLibraryAsJSON([{ id: asset.id, status: "unpublished", created: Date.now(), elements: usesOf(asset) as never }]));
          e.dataTransfer.effectAllowed = "copy";
        }}
        onDragEnd={(e) => {
          if (e.dataTransfer.dropEffect !== "none") void assetFiles(asset).then((f) => f.length && onPictures?.(f));
        }}
        onClick={onInsert}
        aria-label={`Add ${asset.name}`}
        className={`block w-full rounded-[8px] border border-rule bg-white p-2.5 outline-none hover:border-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${wide ? "aspect-[4/3]" : "aspect-square cursor-grab"}`}
      >
        <span ref={holder} aria-hidden="true" className="pointer-events-none block size-full" />
      </button>
      <InlineRename value={asset.name} label="Name" request={renaming} onCommit={(name) => void putAsset({ ...(asset as Asset<"component">), name })} className="mt-1.5 block truncate text-[13px] leading-[17px] font-medium" inputClassName="field mt-1 h-6 w-full rounded-[5px] px-1 text-[13px]" />
      <span className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
        <button type="button" onClick={() => setRenaming((n) => n + 1)} aria-label={`Rename ${asset.name}`} title="Rename" className={`${act} hover:text-ink`}>
          <Icon name="pen" size={15} />
        </button>
        <button type="button" onClick={() => void removeAsset(asset.id)} aria-label={`Remove ${asset.name} from library`} title="Remove from library" className={`${act} hover:text-danger`}>
          <Icon name="trash" size={15} />
        </button>
      </span>
    </li>
  );
}

const drawn = new WeakMap<object, Promise<SVGSVGElement>>();
function draw(asset: Asset<"component"> | Asset<"template">) {
  const known = drawn.get(asset.data);
  if (known) return known;
  const made = (async () =>
    exportToSvg({
      elements: flattenRichBlocks(asset.data.elements as never),
      appState: { exportBackground: false, viewBackgroundColor: "#ffffff", frameRendering: { enabled: true, name: false, outline: false, clip: true } },
      files: Object.fromEntries((await assetFiles(asset)).map((f) => [f.id, f])),
      exportPadding: 4,
      skipInliningFonts: true,
    }))();
  made.catch(() => drawn.delete(asset.data));
  drawn.set(asset.data, made);
  return made;
}
