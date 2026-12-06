"use client";

import { exportToBlob, exportToSvg, serializeAsJSON } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { exportPdf } from "../export-pdf";

type Format = "png" | "svg" | "pdf" | "file";

const FORMATS: [Format, string, string][] = [
  ["png", "PNG", "Image for slides, docs and chat"],
  ["svg", "SVG", "Sharp at any size, editable in vector apps"],
  ["pdf", "PDF", "One page per frame, or the whole board"],
  ["file", ".excalidraw", "Full board, opens in Drawlith or Excalidraw"],
];

function download(blob: Blob, filename: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** The selection plus any text living inside selected shapes. */
function pick(api: ExcalidrawImperativeAPI, selectionOnly: boolean): readonly ExcalidrawElement[] {
  const all = api.getSceneElements();
  if (!selectionOnly) return all;
  const ids = api.getAppState().selectedElementIds;
  return all.filter((e) => ids[e.id] || (e.type === "text" && e.containerId && ids[e.containerId]));
}

export function ExportDialog({ api, name, onClose }: { api: ExcalidrawImperativeAPI; name: string; onClose(): void }) {
  const hasSelection = Object.keys(api.getAppState().selectedElementIds).length > 0;
  const [format, setFormat] = useState<Format>("png");
  const [selectionOnly, setSelectionOnly] = useState(hasSelection);
  const [background, setBackground] = useState(true);
  const [dark, setDark] = useState(false);
  const [scale, setScale] = useState(2);
  const [busy, setBusy] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  const image = format === "png" || format === "svg";
  const only = selectionOnly && format !== "pdf";
  const empty = api.getSceneElements().length === 0;

  useEffect(() => {
    let live = true;
    const elements = pick(api, only);
    if (!elements.length) {
      preview.current?.replaceChildren();
      return;
    }
    void exportToSvg({
      elements,
      appState: { ...api.getAppState(), exportBackground: background || !image, exportWithDarkMode: dark && image },
      files: api.getFiles(),
      exportPadding: 16,
    }).then((svg: SVGSVGElement) => {
      if (!live || !preview.current) return;
      svg.setAttribute("width", "100%");
      svg.setAttribute("height", "100%");
      preview.current.replaceChildren(svg);
    });
    return () => {
      live = false;
    };
  }, [api, only, background, dark, image]);

  const filename = (name || "Untitled").replace(/[\\/:*?"<>|]+/g, "-");
  const run = async () => {
    setBusy(true);
    try {
      const elements = pick(api, only);
      const appState = { ...api.getAppState(), exportBackground: background, exportWithDarkMode: dark };
      const files = api.getFiles();
      if (format === "png") {
        const blob = await exportToBlob({
          elements,
          appState,
          files,
          mimeType: "image/png",
          exportPadding: 16,
          getDimensions: (w: number, h: number) => ({ width: w * scale, height: h * scale, scale }),
        });
        download(blob, `${filename}.png`);
      } else if (format === "svg") {
        const svg = await exportToSvg({ elements, appState, files, exportPadding: 16 });
        download(new Blob([svg.outerHTML], { type: "image/svg+xml" }), `${filename}.svg`);
      } else if (format === "pdf") {
        await exportPdf(api, filename);
      } else {
        const json = serializeAsJSON(elements, api.getAppState(), files, "local");
        download(new Blob([json], { type: "application/json" }), `${filename}.excalidraw`);
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title="Export" onClose={onClose} wide>
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_240px]">
        <div
          className="grid aspect-[4/3] place-items-center border border-rule p-3"
          style={{ background: background || !image ? (dark && image ? "#121212" : api.getAppState().viewBackgroundColor) : "repeating-conic-gradient(var(--bed-2) 0 25%, var(--plate) 0 50%) 0 0 / 16px 16px" }}
        >
          {empty ? <p className="text-[13px] text-muted">This board is empty.</p> : <div ref={preview} aria-label="Preview" role="img" className="size-full" />}
        </div>
        <div className="space-y-4">
          <fieldset className="space-y-1">
            <legend className="mb-1.5 text-[12px] font-medium text-muted">Format</legend>
            {FORMATS.map(([f, label, hint]) => (
              <label key={f} className={`flex cursor-pointer gap-2.5 rounded-[4px] border px-2.5 py-2 ${format === f ? "border-ink bg-plate" : "border-transparent hover:bg-bed-2"}`}>
                <input type="radio" name="format" value={f} checked={format === f} onChange={() => setFormat(f)} className="mt-0.5 accent-[var(--ink)]" />
                <span>
                  <span className="block text-[13px] font-semibold">{label}</span>
                  <span className="block text-[12px] leading-4 text-muted">{hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="space-y-1.5 text-[13px]">
            {hasSelection && format !== "pdf" && (
              <Check label="Selection only" on={selectionOnly} onChange={setSelectionOnly} />
            )}
            {image && <Check label="Include background" on={background} onChange={setBackground} />}
            {image && <Check label="Dark version" on={dark} onChange={setDark} />}
            {format === "png" && (
              <label className="flex items-center justify-between gap-2 pt-1">
                <span>Resolution</span>
                <select
                  value={scale}
                  onChange={(e) => setScale(Number(e.target.value))}
                  className="h-8 rounded-[4px] border border-rule bg-plate px-2 text-[13px] focus:border-ink focus:outline-none"
                >
                  <option value={1}>1×</option>
                  <option value={2}>2×</option>
                  <option value={3}>3×</option>
                </select>
              </label>
            )}
          </div>
          <Button autoFocus variant="primary" size="lg" icon="download" className="w-full" disabled={busy || empty} onClick={run}>
            {busy ? "Exporting…" : `Download ${FORMATS.find(([f]) => f === format)![1]}`}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function Check({ label, on, onChange }: { label: string; on: boolean; onChange(v: boolean): void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-[var(--ink)]" />
      {label}
    </label>
  );
}
