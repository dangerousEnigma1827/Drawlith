"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Keys } from "@/ui/button";
import { Icon, type IconName } from "@/ui/icons";

export type CommandGroup = "Tools" | "Edit" | "View" | "Layout" | "Board" | "Shapes";
const ORDER: CommandGroup[] = ["Tools", "Edit", "View", "Layout", "Board", "Shapes"];

export interface Command {
  id: string;
  label: string;
  group: CommandGroup;
  icon?: IconName;
  shortcut?: string;
  /** Other words people search with ("hide ui" finds Zen mode). */
  keywords?: string;
  run(): void;
}

const RECENT_KEY = "drawlith:recent-commands";
const readRecent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
};

/** Every word typed must start a word of the label (or its keywords): "zo in" finds "Zoom in". */
function score(c: Command, q: string) {
  const words = q.split(/\s+/).filter(Boolean);
  const hay = `${c.label} ${c.keywords ?? ""}`.toLowerCase();
  const label = c.label.toLowerCase();
  let total = 0;
  for (const w of words) {
    const at = hay.search(new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    if (at < 0) {
      if (!hay.includes(w)) return -1;
      total += 3;
    } else total += at < label.length ? 0 : 1;
  }
  return total + (label.startsWith(words[0] ?? "") ? 0 : 1);
}

/** The label with the typed words picked out. */
function Highlighted({ text, query }: { text: string; query: string }) {
  const words = query.split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length) return <>{text}</>;
  const parts = text.split(new RegExp(`(${words.join("|")})`, "ig"));
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <mark key={i} className="bg-transparent font-semibold text-ink">
            {p}
          </mark>
        ) : (
          p
        ),
      )}
    </>
  );
}

type Row = { kind: "command"; command: Command; group: string } | { kind: "find"; query: string; group: string };

/**
 * The command palette: every action by name, grouped, with its key. Recent commands come first;
 * typing filters by the starts of words. When nothing matches, Enter looks for the words on the board.
 */
export function CommandPalette({ commands, onClose, onFind }: { commands: Command[]; onClose(): void; onFind(query: string): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [recent] = useState(readRecent);
  const listId = useId();

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  const rows = useMemo<Row[]>(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      const hits = commands
        .map((command) => ({ command, s: score(command, q) }))
        .filter((h) => h.s >= 0)
        .sort((a, b) => a.s - b.s)
        .map(({ command }) => ({ kind: "command" as const, command, group: "Commands" }));
      return [...hits, { kind: "find", query: query.trim(), group: "On this board" }];
    }
    const byId = new Map(commands.map((c) => [c.id, c]));
    const recents = recent.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])).slice(0, 4);
    const rest = ORDER.flatMap((g) => commands.filter((c) => c.group === g).map((command) => ({ kind: "command" as const, command, group: g as string })));
    return [...recents.map((command) => ({ kind: "command" as const, command, group: "Recent" })), ...rest];
  }, [query, commands, recent]);

  const current = Math.min(active, Math.max(rows.length - 1, 0));
  // Keep the active row in view as the arrows move it.
  useEffect(() => {
    list.current?.querySelector(`[data-index="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const choose = (row: Row | undefined) => {
    if (!row) return;
    onClose();
    if (row.kind === "find") return onFind(row.query);
    localStorage.setItem(RECENT_KEY, JSON.stringify([row.command.id, ...recent.filter((id) => id !== row.command.id)].slice(0, 8)));
    row.command.run();
  };

  const move = (by: number) => {
    const n = rows.length;
    if (n) setActive((current + by + n) % n);
  };

  const hits = rows.filter((r) => r.kind === "command").length;
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
      aria-label="Command palette"
      className="palette mx-auto mt-[13vh] w-[calc(100vw-2rem)] max-w-[620px] overflow-hidden rounded-[14px] border border-rule bg-paper p-0 text-ink shadow-doc backdrop:bg-[rgb(10_12_20/0.32)]"
    >
      <div className="flex items-center gap-3 border-b border-rule px-4">
        <Icon name="command" size={18} className="shrink-0 text-muted" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={rows.length ? `${listId}-${current}` : undefined}
          aria-label="Search commands"
          placeholder="Search commands…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              move(e.key === "ArrowDown" ? 1 : -1);
            } else if (e.key === "PageDown" || e.key === "PageUp") {
              e.preventDefault();
              move(e.key === "PageDown" ? 8 : -8);
            } else if (e.key === "Home" && !query) {
              e.preventDefault();
              setActive(0);
            } else if (e.key === "End" && !query) {
              e.preventDefault();
              setActive(rows.length - 1);
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(rows[current]);
            }
          }}
          className="h-[54px] min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted"
        />
        <Keys combo="Esc" className="opacity-80" />
      </div>
      <ul ref={list} id={listId} role="listbox" aria-label="Commands" className="max-h-[min(56vh,440px)] scroll-py-2 overflow-y-auto p-1.5">
        {rows.map((row, i) => {
          const on = i === current;
          const heading = i === 0 || rows[i - 1].group !== row.group;
          return (
            <li key={row.kind === "find" ? "find" : `${row.group}-${row.command.id}`} role="presentation">
              {heading && (
                <p role="presentation" className="px-3 pt-2.5 pb-1 text-[13px] font-medium text-muted first:pt-1.5">
                  {row.kind === "find" && !hits ? `No commands match “${query.trim()}”` : row.group}
                </p>
              )}
              <div
                id={`${listId}-${i}`}
                data-index={i}
                role="option"
                aria-selected={on}
                onPointerMove={() => active !== i && setActive(i)}
                onClick={() => choose(row)}
                className={`relative flex h-10 cursor-pointer items-center gap-3 rounded-[9px] px-3 text-[14px] ${on ? "bg-paper-2" : ""}`}
              >
                {on && <span aria-hidden="true" className="absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-full bg-cobalt" />}
                <span className={`grid w-5 shrink-0 place-items-center transition-colors ${on ? "text-ink" : "text-muted"}`}>
                  <Icon name={row.kind === "find" ? "search" : (row.command.icon ?? "command")} size={18} />
                </span>
                <span className="min-w-0 flex-1 truncate text-muted">
                  {row.kind === "find" ? (
                    <>
                      Find <span className="font-medium text-ink">“{row.query}”</span> on the board
                    </>
                  ) : (
                    <span className="text-ink">
                      <Highlighted text={row.command.label} query={query.trim()} />
                    </span>
                  )}
                </span>
                {row.kind === "command" && row.command.shortcut ? <Keys combo={row.command.shortcut} /> : row.kind === "find" ? <Keys combo="Enter" /> : null}
              </div>
            </li>
          );
        })}
      </ul>
      <footer className="flex items-center gap-4 border-t border-rule bg-paper-2/60 px-4 py-2.5 text-[13px] text-muted">
        <Hint keys="↑↓">move</Hint>
        <Hint keys="Enter">run</Hint>
        <Hint keys="Esc">close</Hint>
        <span className="ml-auto tabular-nums">{query.trim() ? `${hits} ${hits === 1 ? "command" : "commands"}` : `${commands.length} commands`}</span>
      </footer>
    </dialog>
  );
}

function Hint({ keys, children }: { keys: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <Keys combo={keys} />
      {children}
    </span>
  );
}
