"use client";

import { useState, useSyncExternalStore } from "react";
import { clearFormat, focusWords, selection, setFormat, type Selected } from "../text-format";
import { MarkRow } from "./effect-controls";
import { FormatBar } from "./format-bar";
import { BoxAct, ColorPicker, PanelAct, useColours, type Swatch } from "./style-bar";

/** While some words of a text are selected: the quick bar beside them, and the panel with everything. */
export function WordFormatting({ docked, narrow, onHide }: { /** The properties panel is in use: this takes its place. */ docked: boolean; narrow: boolean; onHide(): void }) {
  const at = useSyncExternalStore(selection.subscribe, selection.get, () => null);
  const [asked, setAsked] = useState(false);
  if (!at) return null;
  const open = docked || asked;
  return (
    <>
      <FormatBar at={at} aside={open && !narrow ? 300 : 0} onMore={open ? undefined : () => setAsked(true)} />
      {open && (
        <div className={`pointer-events-none fixed z-30 flex items-start ${narrow ? "inset-x-2 bottom-[68px] max-h-[45dvh] justify-center" : "top-[68px] right-3 bottom-[84px]"}`}>
          <WordsPanel
            at={at}
            onHide={() => {
              focusWords();
              setAsked(false);
              if (docked) onHide();
            }}
          />
        </div>
      )}
    </>
  );
}

/** The properties of the selected words: the same controls as for a whole text, for what words can have. */
function WordsPanel({ at, onHide }: { at: Selected; onHide(): void }) {
  const { hues, strokes } = useColours();
  const bands: Swatch[] = [["transparent", "None"], ...hues.map((h): Swatch => [h.shades[1], h.name])];
  const { marks } = at;
  const highlight = marks.h === null ? null : ((marks.h as string | undefined) ?? "transparent");
  return (
    <aside
      aria-label="Selected words"
      data-words
      // Pressing a button leaves the caret in the text. A field being typed in gives its value up first, as usual.
      onMouseDownCapture={(e) => {
        if (document.activeElement instanceof HTMLTextAreaElement && !(e.target as HTMLElement).closest("input, label")) e.preventDefault();
      }}
      onPointerUpCapture={(e) => {
        if (!(e.target as HTMLElement).closest("input, label")) requestAnimationFrame(focusWords);
      }}
      onKeyDown={(e) => {
        // Not for the board: a letter here would pick a tool and end the writing.
        e.stopPropagation();
        if (e.key === "Escape") requestAnimationFrame(focusWords);
      }}
      // The engine takes focus back from anything without its class `properties-content`.
      className="properties-content rise pointer-events-auto flex max-h-full w-[288px] flex-col overflow-hidden rounded-[12px] border border-rule bg-paper text-ink shadow-doc"
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-rule pr-1.5 pl-4">
        <h2 className="shrink-0 text-[15px] font-semibold">Selected words</h2>
        <span className="min-w-0 flex-1 truncate text-[13px] text-muted">“{at.words}”</span>
        <PanelAct icon="close" label="Hide properties" hint="The bar beside the words stays. Bring the panel back from its last button." onPress={onHide} />
      </header>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        <ColorPicker title="Text colour" colors={strokes} value={at.color} onPick={(c) => setFormat("c", c)} />
        <ColorPicker title="Highlight" colors={bands} value={highlight} onPick={(c) => setFormat("h", c === "transparent" ? undefined : c)} />
        <MarkRow on={(key) => marks[key] === true} hint="Only the selected words." onChange={(key, on) => setFormat(key, on || undefined)} />
        <div className="flex">
          <BoxAct icon="eraser" label="Clear formatting" hint="These words look like the rest of the text again." onPress={clearFormat} />
        </div>
        <p className="text-[13px] text-muted">Only these words change. Size and typeface belong to the whole text: click in it, with no words selected, to change them.</p>
      </div>
    </aside>
  );
}
