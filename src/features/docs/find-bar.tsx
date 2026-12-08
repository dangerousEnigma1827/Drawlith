"use client";

import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { useEffect, useState } from "react";
import { IconButton } from "@/ui/button";
import { findKey } from "./extensions";

/** Find (and replace) in the document: an instrument under the top-right controls. */
export function FindBar({ editor, canReplace, onClose }: { editor: Editor; canReplace: boolean; onClose(): void }) {
  const [query, setQuery] = useState("");
  const [replace, setReplace] = useState("");
  const [caseSensitive, setCase] = useState(false);
  const found = useEditorState({ editor, selector: (s) => findKey.getState(s.editor.state) ?? null });

  useEffect(() => {
    editor.commands.setFind(query, caseSensitive);
  }, [editor, query, caseSensitive]);
  useEffect(() => () => void editor.commands.setFind(""), [editor]);

  const count = found?.matches.length ?? 0;
  const close = () => {
    onClose();
    editor.commands.focus();
  };
  const field = "field-inst h-9 w-full min-w-0 rounded-[8px] bg-inst-2! px-2.5 text-[14px] text-on-inst placeholder:text-on-inst-muted";
  return (
    <div
      role="search"
      aria-label="Find in document"
      className="rise fixed top-[62px] right-2 z-40 w-[min(380px,calc(100vw-16px))] rounded-[12px] bg-inst p-2 text-on-inst shadow-inst sm:right-3"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <div className="flex items-center gap-1">
        <input
          autoFocus
          aria-label="Find"
          placeholder="Find"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              editor.commands.findStep(e.shiftKey ? -1 : 1);
            }
          }}
          className={field}
        />
        <span aria-live="polite" className="w-16 shrink-0 text-center text-[13px] text-on-inst-muted">
          {query ? (count ? `${(found?.index ?? 0) + 1} of ${count}` : "None") : ""}
        </span>
        <IconButton tone="inst" icon="back" label="Previous match" size={32} onPress={() => editor.commands.findStep(-1)} />
        <IconButton tone="inst" icon="next" label="Next match" size={32} onPress={() => editor.commands.findStep(1)} />
        <IconButton tone="inst" icon="close" label="Close find" size={32} onPress={close} />
      </div>
      {canReplace && (
        <div className="mt-1.5 flex items-center gap-1">
          <input aria-label="Replace with" placeholder="Replace with" value={replace} onChange={(e) => setReplace(e.target.value)} className={field} />
          <button type="button" disabled={!count} onClick={() => editor.commands.replaceCurrent(replace)} className="h-9 shrink-0 rounded-[8px] px-2.5 text-[13px] font-medium hover:bg-inst-2 disabled:opacity-40">
            Replace
          </button>
          <button type="button" disabled={!count} onClick={() => editor.commands.replaceAll(replace)} className="h-9 shrink-0 rounded-[8px] px-2.5 text-[13px] font-medium hover:bg-inst-2 disabled:opacity-40">
            All
          </button>
        </div>
      )}
      <label className="mt-1.5 flex items-center gap-2 px-1 text-[13px] text-on-inst-muted">
        <input type="checkbox" checked={caseSensitive} onChange={(e) => setCase(e.target.checked)} />
        Match case
      </label>
    </div>
  );
}
