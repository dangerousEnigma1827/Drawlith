"use client";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Keys } from "@/ui/button";
import { Icon, type IconName } from "@/ui/icons";

export interface Command {
  id: string;
  label: string;
  icon?: IconName;
  shortcut?: string;
  run(): void;
}

type Row = { kind: "command"; command: Command } | { kind: "text"; id: string; text: string };

/**
 * One keyboard surface for everything: type to run a command, or to find words on the board.
 * Opened with Ctrl+/ (commands first) or Ctrl+F (finding first).
 */
export function CommandPalette({
  api,
  commands,
  mode,
  onClose,
}: {
  api: ExcalidrawImperativeAPI;
  commands: Command[];
  mode: "commands" | "find";
  onClose(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  const rows = useMemo<Row[]>(() => {
    const q = query.trim().toLowerCase();
    const texts: Row[] = q
      ? api
          .getSceneElements()
          .filter((e) => e.type === "text" && e.text.toLowerCase().includes(q))
          .slice(0, 30)
          .map((e) => ({ kind: "text", id: e.id, text: (e as { text: string }).text }))
      : [];
    const cmds: Row[] =
      mode === "find" && !q
        ? []
        : commands.filter((c) => !q || c.label.toLowerCase().includes(q)).map((command) => ({ kind: "command", command }));
    return mode === "find" ? [...texts, ...(q ? cmds : [])] : [...cmds, ...texts];
  }, [query, api, commands, mode]);

  const choose = (row: Row | undefined) => {
    if (!row) return;
    onClose();
    if (row.kind === "command") {
      row.command.run();
      return;
    }
    const el = api.getSceneElements().find((e) => e.id === row.id);
    if (!el) return;
    const target = el.type === "text" && el.containerId ? (api.getSceneElements().find((e) => e.id === el.containerId) ?? el) : el;
    api.updateScene({ appState: { selectedElementIds: { [target.id]: true } } as never });
    api.scrollToContent(target, { animate: true, duration: 300 });
  };

  const current = Math.min(active, Math.max(rows.length - 1, 0));
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
      aria-label={mode === "find" ? "Find on board" : "Command palette"}
      className="mx-auto mt-[12vh] w-[calc(100vw-2rem)] max-w-[600px] overflow-hidden rounded-[12px] border border-rule bg-paper p-0 text-ink shadow-doc"
    >
      <div className="flex items-center gap-2.5 border-b border-rule px-4">
        <Icon name="search" className="text-muted" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={rows.length ? `${listId}-${current}` : undefined}
          aria-label={mode === "find" ? "Find text on this board" : "Search commands and text on this board"}
          placeholder={mode === "find" ? "Find text on this board" : "Type a command, or text to find on the board"}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const n = rows.length;
              if (n) setActive((current + (e.key === "ArrowDown" ? 1 : -1) + n) % n);
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(rows[current]);
            }
          }}
          className="h-14 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted"
        />
      </div>
      <ul id={listId} role="listbox" aria-label="Results" className="max-h-[50vh] overflow-auto p-1.5">
        {rows.map((row, i) => {
          const on = i === current;
          const firstText = row.kind === "text" && (i === 0 || rows[i - 1].kind !== "text");
          return (
            <li key={row.kind === "text" ? `t-${row.id}` : row.command.id} role="presentation">
              {firstText && <p className="px-2.5 pt-3 pb-1 text-[13px] font-medium text-muted">On this board</p>}
              <div
                id={`${listId}-${i}`}
                role="option"
                aria-selected={on}
                onPointerMove={() => setActive(i)}
                onClick={() => choose(row)}
                className={`flex h-10 cursor-default items-center gap-3 rounded-[8px] px-2.5 text-[14px] ${on ? "bg-cobalt-soft" : ""}`}
              >
                <span className={`grid w-5 place-items-center ${on ? "text-cobalt" : "text-muted"}`}>
                  <Icon name={row.kind === "text" ? "text" : (row.command.icon ?? "command")} size={18} />
                </span>
                <span className="flex-1 truncate">{row.kind === "text" ? row.text.replace(/\s+/g, " ") : row.command.label}</span>
                {row.kind === "command" && row.command.shortcut && <Keys combo={row.command.shortcut} />}
              </div>
            </li>
          );
        })}
        {!rows.length && (
          <li className="px-3 py-8 text-center text-[14px] text-muted">
            {query.trim() ? "Nothing matches. Text search covers words on this board." : "Start typing to find text on this board."}
          </li>
        )}
      </ul>
    </dialog>
  );
}
