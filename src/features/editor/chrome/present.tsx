"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useCallback, useEffect, useState } from "react";
import { IconButton, Keys } from "@/ui/button";

/** Frames in reading order: top to bottom, then left to right. */
export function slidesOf(elements: readonly ExcalidrawElement[]) {
  return elements
    .filter((e) => !e.isDeleted && (e.type === "frame" || e.type === "magicframe"))
    .sort((a, b) => (Math.abs(a.y - b.y) > 40 ? a.y - b.y : a.x - b.x));
}

/**
 * Presenting: each frame fills the screen in turn, the rest of the interface steps aside, and
 * the laser pointer is one key away. With no frames, the whole board is one slide.
 */
export function Presenter({ api, onExit }: { api: ExcalidrawImperativeAPI; onExit(): void }) {
  const [slides] = useState(() => slidesOf(api.getSceneElements()));
  const [at, setAt] = useState(0);
  const count = Math.max(slides.length, 1);

  const show = useCallback(
    (i: number) => {
      const target = slides[i];
      api.scrollToContent(target ? [target] : api.getSceneElements(), { fitToViewport: true, viewportZoomFactor: 0.94, animate: true, duration: 300 });
    },
    [api, slides],
  );

  useEffect(() => {
    api.updateScene({ appState: { selectedElementIds: {} } as never });
    api.setActiveTool({ type: "laser" });
    void document.documentElement.requestFullscreen?.().catch(() => {});
    const onFull = () => !document.fullscreenElement && onExit();
    document.addEventListener("fullscreenchange", onFull);
    return () => {
      document.removeEventListener("fullscreenchange", onFull);
      api.setActiveTool({ type: "selection" });
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, [api, onExit]);

  useEffect(() => show(at), [at, show]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key)) setAt((i) => Math.min(i + 1, count - 1));
      else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) setAt((i) => Math.max(i - 1, 0));
      else if (e.key === "Home") setAt(0);
      else if (e.key === "End") setAt(count - 1);
      else if (e.key === "Escape") onExit();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [count, onExit]);

  const name = slides[at] && "name" in slides[at] ? (slides[at] as { name: string | null }).name : null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center">
      <div role="toolbar" aria-label="Presenting" className="rise pointer-events-auto flex items-center gap-1 rounded-[12px] bg-inst p-1 pl-2 text-[14px] text-on-inst shadow-inst">
        <IconButton tone="inst" icon="back" label="Previous" shortcut="←" tooltip="top" size={36} isDisabled={at === 0} onPress={() => setAt((i) => i - 1)} />
        <span aria-live="polite" className="min-w-24 px-1 text-center tabular-nums">
          {at + 1} / {count}
          {name ? <span className="text-on-inst-muted"> · {name}</span> : null}
        </span>
        <IconButton tone="inst" icon="next" label="Next" shortcut="→" tooltip="top" size={36} isDisabled={at >= count - 1} onPress={() => setAt((i) => i + 1)} />
        <span aria-hidden="true" className="mx-1 h-6 w-px bg-inst-rule" />
        <span className="hidden items-center gap-1.5 px-1 text-[13px] text-on-inst-muted sm:flex">
          Laser on · <Keys combo="Esc" tone="inst" /> to stop
        </span>
        <IconButton tone="inst" icon="close" label="Stop presenting" shortcut="Esc" tooltip="top" size={36} onPress={onExit} />
      </div>
    </div>
  );
}
