"use client";

import { exportToBlob, exportToSvg } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useEffect, useRef, useState } from "react";
import { download } from "@/lib/download";
import type { BoardSettings } from "@/features/sync/board-settings";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { boardFile, fileElements, selectedForFile } from "../board-file";
import { exportPdf } from "../export-pdf";
import { exportSelection, isFrame } from "../frames";
import { flattenRichBlocks } from "@/features/docs/rich-flatten";

type Format = "png" | "svg" | "pdf" | "file";

const FORMATS: [Format, string, string][] = [
  ["png", "Image (PNG)", "For slides, docs and chat"],
  ["svg", "Vector (SVG)", "Sharp at any size"],
  ["pdf", "PDF", "A page per frame"],
  ["file", "Board file", "Editable .excalidraw"],
];

function pick(api: ExcalidrawImperativeAPI, selectionOnly: boolean) {
  const all = api.getSceneElements();
  return selectionOnly ? exportSelection(all, api.getAppState().selectedElementIds) : { elements: all, frame: null };
}

export function ExportDialog({ api, name, settings, onClose }: { api: ExcalidrawImperativeAPI; name: string; /** The board's, for its file. */ settings(): BoardSettings; onClose(): void }) {
  const hasSelection = Object.keys(api.getAppState().selectedElementIds).length > 0;
  const [format, setFormat] = useState<Format>("png");
  const [selectionOnly, setSelectionOnly] = useState(hasSelection);
  const [background, setBackground] = useState(true);
  const [dark, setDark] = useState(false);
  const [scale, setScale] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = useRef<HTMLDivElement>(null);
  const image = format === "png" || format === "svg";
  const selectedIds = api.getAppState().selectedElementIds;
  const chosenFrames = api.getSceneElements().filter((e) => isFrame(e) && selectedIds[e.id]);
  const only = selectionOnly && (format !== "pdf" || chosenFrames.length > 0);
  const empty = (format === "file" ? fileElements(api.getSceneElementsIncludingDeleted()) : api.getSceneElements()).length === 0;

  useEffect(() => {
    let live = true;
    const { elements, frame } = pick(api, only);
    if (!elements.length) {
      preview.current?.replaceChildren();
      return;
    }
    void exportToSvg({
      elements: flattenRichBlocks(elements),
      appState: { ...api.getAppState(), exportBackground: background || !image, exportWithDarkMode: dark && image },
      files: api.getFiles(),
      exportPadding: frame ? 0 : 16,
      exportingFrame: frame,
    }).then((svg: SVGSVGElement) => {
      if (!live || !preview.current) return;
      svg.setAttribute("width", "100%");
      svg.setAttribute("height", "100%");
      preview.current.replaceChildren(svg);
    }, () => live && setError("The preview couldn't be drawn. You can still try to download."));
    return () => {
      live = false;
    };
  }, [api, only, background, dark, image]);

  const filename = (name || "Untitled").replace(/[\\/:*?"<>|]+/g, "-");
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const { elements, frame } = pick(api, only);
      const appState = { ...api.getAppState(), exportBackground: background, exportWithDarkMode: dark };
      const files = api.getFiles();
      if (format === "png") {
        const blob = await exportToBlob({
          elements: flattenRichBlocks(elements),
          appState,
          files,
          mimeType: "image/png",
          exportPadding: frame ? 0 : 16,
          exportingFrame: frame,
          getDimensions: (w: number, h: number) => ({ width: w * scale, height: h * scale, scale }),
        });
        download(blob, `${filename}.png`);
      } else if (format === "svg") {
        const svg = await exportToSvg({ elements: flattenRichBlocks(elements), appState, files, exportPadding: frame ? 0 : 16, exportingFrame: frame });
        download(new Blob([svg.outerHTML], { type: "image/svg+xml" }), `${filename}.svg`);
      } else if (format === "pdf") {
        await exportPdf(api, filename, only ? new Set(chosenFrames.map((f) => f.id)) : undefined);
      } else {
        const every = api.getSceneElementsIncludingDeleted();
        download(boardFile(api, only ? selectedForFile(every, selectedIds) : fileElements(every), settings()), `${filename}.excalidraw`);
      }
      onClose();
    } catch {
      setError(format === "png" && scale > 1 ? "That image couldn't be made. It may be too large: try a lower resolution." : "That couldn't be exported. Try again, or choose another format.");
    } finally {
      setBusy(false);
    }
  };

  const label = FORMATS.find(([f]) => f === format)![1];
  return (
    <Dialog
      title="Export"
      description={format === "pdf" ? "Each frame becomes a page, in presenting order, with those you skip when presenting too. Without frames, the whole board is one page. Pages are always light, on the board's background." : format === "file" ? "Opens again as it is, hidden layers included. The preview shows what isn't hidden." : "What you see in the preview is what you get."}
      size="xl"
      onClose={onClose}
      footer={
        <>
          {error && (
            <p role="alert" className="mr-auto text-[14px] text-danger">
              {error}
            </p>
          )}
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button autoFocus variant="primary" icon="download" disabled={busy || empty} onClick={run}>
            {busy ? "Exporting…" : `Download ${format === "file" ? "board file" : format.toUpperCase()}`}
          </Button>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_272px]">
        <div
          className="grid aspect-[4/3] place-items-center overflow-hidden rounded-[10px] border border-rule p-4"
          style={{
            backgroundColor: "var(--paper-2)",
            backgroundImage: "radial-gradient(var(--rule) 1px, transparent 1px)",
            backgroundSize: "14px 14px",
          }}
        >
          {empty ? (
            <p className="text-[14px] text-muted">This board is empty, so there's nothing to export yet.</p>
          ) : (
            <div ref={preview} aria-label={`Preview of the ${label}`} role="img" className="size-full drop-shadow-sm" />
          )}
        </div>
        <div className="space-y-5">
          <fieldset>
            <legend className="mb-2 text-[13px] font-semibold">Format</legend>
            <div className="grid grid-cols-2 gap-2">
              {FORMATS.map(([f, name, hint]) => (
                <label
                  key={f}
                  className={`relative cursor-pointer rounded-[10px] border p-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cobalt ${
                    format === f ? "border-cobalt bg-cobalt-soft shadow-[inset_0_0_0_1px_var(--cobalt)]" : "border-rule hover:bg-paper-2"
                  }`}
                >
                  <input type="radio" name="format" value={f} checked={format === f} onChange={() => setFormat(f)} className="sr-only" />
                  <span className={`block text-[14px] font-semibold ${format === f ? "text-cobalt" : ""}`}>{name}</span>
                  <span className="mt-0.5 block text-[13px] leading-[18px] text-muted">{hint}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {format !== "pdf" && format !== "file" && (
            <fieldset className="space-y-1">
              <legend className="mb-2 text-[13px] font-semibold">Options</legend>
              {hasSelection && <Check label="Only the selection" on={selectionOnly} onChange={setSelectionOnly} />}
              <Check label="Include the background" on={background} onChange={setBackground} />
              <Check label="Dark version" on={dark} onChange={setDark} />
              {format === "png" && (
                <div className="flex items-center justify-between gap-3 pt-2">
                  <span className="text-[14px]">Resolution</span>
                  <div role="group" aria-label="Resolution" className="flex gap-1 rounded-[8px] bg-paper-2 p-1">
                    {[1, 2, 3].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={scale === n}
                        onClick={() => setScale(n)}
                        className={`h-8 w-11 rounded-[6px] text-[13px] font-semibold ${scale === n ? "bg-paper text-cobalt shadow-[0_0_0_1.5px_var(--cobalt)]" : "hover:bg-paper-3"}`}
                      >
                        {n}×
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </fieldset>
          )}
          {((format === "file" && hasSelection) || (format === "pdf" && chosenFrames.length > 0)) && (
            <fieldset>
              <legend className="mb-2 text-[13px] font-semibold">Options</legend>
              <Check label={format === "pdf" ? (chosenFrames.length === 1 ? "Only the selected frame" : "Only the selected frames") : "Only the selection"} on={selectionOnly} onChange={setSelectionOnly} />
            </fieldset>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function Check({ label, on, onChange }: { label: string; on: boolean; onChange(v: boolean): void }) {
  return (
    <label className="flex h-9 cursor-pointer items-center gap-3 text-[14px]">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="size-[18px] accent-[var(--cobalt)]" />
      {label}
    </label>
  );
}
