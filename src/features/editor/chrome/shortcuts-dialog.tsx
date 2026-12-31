"use client";

import { useState } from "react";
import { Keys } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Icon } from "@/ui/icons";
import { MOD } from "./keys";
import { BOARD_KEYS, type Group } from "./shortcuts";

export function ShortcutsDialog({ keys = BOARD_KEYS, onClose }: { keys?: Group[]; onClose(): void }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const groups = keys.map(([name, rows]) => [name, q ? rows.filter(([what, combos, note = ""]) => [what, name, note, ...combos].some((t) => t.toLowerCase().includes(q))) : rows] as const).filter(
    ([, rows]) => rows.length,
  );
  return (
    <Dialog title="Keyboard shortcuts" description={keys === BOARD_KEYS ? "Press ? on the board to open this list again." : undefined} size="lg" onClose={onClose}>
      <div className="sticky top-0 z-10 -mx-6 bg-paper px-6 pb-3">
        <label className="relative block">
          <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search by name or key, e.g. zoom, ${MOD}D`}
            aria-label="Search shortcuts"
            className="field h-10 w-full rounded-[8px] pr-3 pl-10 text-[15px]"
          />
        </label>
      </div>
      {groups.length === 0 ? (
        <p className="py-10 text-center text-[14px] text-muted">No shortcut matches “{query.trim()}”.</p>
      ) : (
        <div className="space-y-6">
          {groups.map(([group, rows]) => (
            <section key={group} aria-labelledby={`sc-${group}`}>
              <h3 id={`sc-${group}`} className="mb-1 text-[14px] font-semibold">
                {group}
              </h3>
              <dl className="-mx-2">
                {rows.map(([what, combos, note]) => (
                  <div key={what} className="flex min-h-10 items-center gap-4 rounded-[6px] px-2 py-1 hover:bg-paper-2">
                    <dt className="flex-1 text-[14px]">{what}</dt>
                    <dd className="flex shrink-0 items-center gap-2">
                      {combos.map((c) => (
                        <Keys key={c} combo={c} />
                      ))}
                      {note && <span className="text-[13px] text-muted">{note}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      )}
    </Dialog>
  );
}
