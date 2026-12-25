"use client";

import { exportToSvg } from "@excalidraw/excalidraw";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/ui/button";
import { assetFiles, useAssets, type Asset } from "../assets";
import { fresh, plainOf } from "../components";
import type { Engine } from "../engine";
import { AssetTile } from "./asset-tile";
import { buildTemplate, placeInFreeSpace, TEMPLATES, type Template } from "../templates";

const GROUPS = ["Diagrams", "Planning", "Slides and posters"] as const;

/** Ready-made boards to start from. Each is ordinary shapes and text, placed beside what you have. */
export default function TemplatesTab({ engine, onInserted, onSave, hasSelection }: { engine: Engine; onInserted(): void; onSave(): void; hasSelection: boolean }) {
  const [adding, setAdding] = useState<string | null>(null);
  const mine = useAssets("template");
  const addMine = async (t: Asset<"template">) => {
    const pictures = await assetFiles(t);
    if (pictures.length) engine.api.addFiles(pictures);
    placeInFreeSpace(engine, fresh(plainOf(t.data)), window.innerWidth > 700 ? 300 : 0);
    onInserted();
  };
  const add = async (t: Template) => {
    setAdding(t.id);
    try {
      placeInFreeSpace(engine, await buildTemplate(t), window.innerWidth > 700 ? 300 : 0);
      onInserted();
    } finally {
      setAdding(null);
    }
  };
  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto border-t border-rule p-4">
      <section aria-label="Your templates">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[13px] font-semibold">Yours</h3>
          <Button variant="quiet" size="sm" icon="plus" onClick={onSave}>
            {hasSelection ? "Save selection" : "Save this board"}
          </Button>
        </div>
        {mine.length ? (
          <ul className="grid grid-cols-2 gap-x-2 gap-y-3">
            {mine.map((t) => (
              <AssetTile key={t.id} asset={t} wide onInsert={() => void addMine(t)} />
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-muted">Save a board or a selection you often start from, and it will be here on every board.</p>
        )}
      </section>
      <p className="text-[13px] text-muted">Added beside what is on your board. Every part can be changed.</p>
      {GROUPS.map((g) => (
        <section key={g} aria-label={g}>
          <h3 className="mb-2 text-[13px] font-semibold">{g}</h3>
          <ul className="grid grid-cols-2 gap-x-2 gap-y-3">
            {TEMPLATES.filter((t) => t.group === g).map((t) => (
              <li key={t.id}>
                <button type="button" title={t.hint} disabled={adding !== null} onClick={() => void add(t)} className="group block w-full rounded-[8px] text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt">
                  <span className="block aspect-[4/3] rounded-[8px] border border-rule bg-white p-2 group-hover:border-cobalt">
                    <Preview template={t} />
                  </span>
                  <span className="mt-1.5 block text-[13px] leading-[17px] font-medium">{t.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const drawn = new Map<string, Promise<SVGSVGElement>>();
const draw = (t: Template) => {
  let p = drawn.get(t.id);
  if (!p) {
    p = buildTemplate(t).then((elements) =>
      exportToSvg({
        elements: elements as never,
        appState: { exportBackground: false, frameRendering: { enabled: true, name: false, outline: false, clip: true } },
        files: null,
        exportPadding: 0,
        skipInliningFonts: true,
      }),
    );
    p.catch(() => drawn.delete(t.id));
    drawn.set(t.id, p);
  }
  return p;
};

function Preview({ template }: { template: Template }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let live = true;
    draw(template).then(
      (svg) => {
        if (!live || !ref.current) return;
        const copy = svg.cloneNode(true) as SVGSVGElement;
        copy.setAttribute("width", "100%");
        copy.setAttribute("height", "100%");
        ref.current.replaceChildren(copy);
      },
      () => {},
    );
    return () => void (live = false);
  }, [template]);
  return <span ref={ref} aria-hidden="true" className="pointer-events-none block size-full" />;
}
