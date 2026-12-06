"use client";

import { Button as AriaButton } from "react-aria-components";
import { IconButton } from "@/ui/button";
import type { EditorUi } from "../editor-ui";
import { MOD, SHIFT } from "./keys";

/** Bottom strip: history on the left, what's on the board in the middle, zoom on the right. */
export function StatusBar({
  ui,
  canEdit,
  run,
  onShortcuts,
}: {
  ui: EditorUi;
  canEdit: boolean;
  run(action: string): void;
  onShortcuts(): void;
}) {
  const n = ui.selected.length;
  return (
    <footer className="flex h-8 items-center gap-1 border-t border-rule bg-bed px-1.5 text-[12px] text-muted">
      {canEdit && (
        <>
          <IconButton icon="undo" label="Undo" shortcut={`${MOD}Z`} tooltip="top" size={28} onPress={() => run("undo")} />
          <IconButton icon="redo" label="Redo" shortcut={`${MOD}${SHIFT}Z`} tooltip="top" size={28} onPress={() => run("redo")} />
          <span aria-hidden="true" className="mx-1.5 h-4 w-px bg-rule" />
        </>
      )}
      <span className="px-1">
        {ui.count === 0 ? "Empty board" : `${ui.count} ${ui.count === 1 ? "element" : "elements"}`}
        {n > 0 && <span className="text-ink">, {n} selected</span>}
      </span>
      <div className="ml-auto flex items-center gap-0.5">
        <IconButton icon="minus" label="Zoom out" shortcut={`${MOD}−`} tooltip="top" size={28} onPress={() => run("zoomOut")} />
        <AriaButton
          onPress={() => run("resetZoom")}
          aria-label={`Zoom ${ui.zoom}%. Reset to 100%`}
          className="h-7 w-12 rounded-[4px] text-center font-medium text-ink outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-ink data-[hovered]:bg-bed-2"
        >
          {ui.zoom}%
        </AriaButton>
        <IconButton icon="plus" label="Zoom in" shortcut={`${MOD}+`} tooltip="top" size={28} onPress={() => run("zoomIn")} />
        <IconButton icon="fit" label="Fit everything" shortcut={`${SHIFT}1`} tooltip="top" size={28} onPress={() => run("zoomToFit")} />
        <span aria-hidden="true" className="mx-1.5 h-4 w-px bg-rule" />
        <IconButton icon="keyboard" label="Keyboard shortcuts" shortcut="?" tooltip="top" size={28} onPress={onShortcuts} />
      </div>
    </footer>
  );
}
