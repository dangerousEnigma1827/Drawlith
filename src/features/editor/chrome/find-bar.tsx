"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { isRichBlock } from "@/features/docs/rich-flatten";
import { IconButton } from "@/ui/button";
import { Icon } from "@/ui/icons";
import type { Engine } from "../engine";
import { pattern, replaceWords, wordsOf } from "../replace";
import { MOD, SHIFT } from "./keys";

type Match = { id: string; x: number; y: number; w: number; h: number; /** Words in a block: found, but not replaced here. */ block: boolean };

/** Words on the board, frames' names and rich text and code blocks included, in reading order (top to bottom, left to right). */
function findMatches(api: ExcalidrawImperativeAPI, query: string, matchCase: boolean): Match[] {
  if (!query.trim()) return [];
  const out: Match[] = [];
  for (const e of api.getSceneElements() as readonly ExcalidrawElement[]) {
    const text = wordsOf(e);
    // A new pattern each time: one with the g flag remembers where it stopped.
    if (!pattern(query, matchCase).test(text)) continue;
    out.push({ id: e.id, x: e.x, y: e.y, w: e.width, h: e.height, block: isRichBlock(e) });
  }
  return out.sort((a, b) => (Math.abs(a.y - b.y) > 8 ? a.y - b.y : a.x - b.x));
}

const word = "h-[34px] shrink-0 rounded-[8px] px-2.5 text-[14px] font-medium outline-none hover:bg-inst-2 focus-visible:outline-2 focus-visible:outline-cobalt disabled:opacity-40";

/** The view, re-read whenever the board scrolls or zooms. */
function useViewport(api: ExcalidrawImperativeAPI) {
  const cache = useRef({ x: 0, y: 0, z: 1 });
  return useSyncExternalStore(
    (cb) => api.onScrollChange(cb),
    () => {
      const s = api.getAppState();
      const c = cache.current;
      if (c.x !== s.scrollX || c.y !== s.scrollY || c.z !== s.zoom.value) cache.current = { x: s.scrollX, y: s.scrollY, z: s.zoom.value };
      return cache.current;
    },
    () => cache.current,
  );
}

/**
 * Find on board: a small instrument under the top bar, out of the drawing's way. Every match is
 * marked on the board like a highlighter stroke; the current one also carries your cobalt ring.
 * Enter and the arrows step through them, and the board glides to each.
 */
export function FindBar({ api, engine, initial = "", replace: startReplacing = false, onClose }: { api: ExcalidrawImperativeAPI; /** Given to those who can edit: it offers replacing too. */ engine?: Engine; initial?: string; replace?: boolean; onClose(): void }) {
  const [matchCase, setMatchCase] = useState(false);
  const [replacing, setReplacing] = useState(startReplacing);
  const [next, setNext] = useState("");
  const [said, setSaid] = useState("");
  /** Goes up when words on the board were replaced, to look again. */
  const [edits, setEdits] = useState(0);
  const [query, setQuery] = useState(initial);
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const view = useViewport(api);
  const matches = useMemo(() => {
    void edits;
    return findMatches(api, query, matchCase);
  }, [api, query, matchCase, edits]);
  const current = matches.length ? Math.min(index, matches.length - 1) : -1;

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const go = (i: number) => {
    if (!matches.length) return;
    const n = (i + matches.length) % matches.length;
    setIndex(n);
    const el = api.getSceneElements().find((e) => e.id === matches[n].id);
    if (el) api.scrollToContent([el], { animate: true, duration: 220 });
  };

  const replace = (which: Match[]) => {
    if (!engine || !which.length) return;
    const n = replaceWords(engine, new Set(which.map((m) => m.id)), pattern(query, matchCase), next);
    setEdits((e) => e + 1);
    const blocks = which.filter((m) => m.block).length;
    const locked = which.length - n - blocks;
    setSaid(which.length === 1 ? (n ? "Replaced" : blocks ? "In a block: change it there" : "Locked: unlock it to change it") : `Replaced in ${n} ${n === 1 ? "place" : "places"}${locked ? `, ${locked} locked` : ""}${blocks ? `, ${blocks} in blocks left` : ""}`);
    // The next one takes its place; after one left as it is, step past it.
    if (which.length === 1 && !n) go(current + 1);
  };

  const close = () => {
    onClose();
    // Back to drawing, with the match you stopped on selected.
    const m = matches[current];
    if (m) {
      const el = api.getSceneElements().find((e) => e.id === m.id);
      const target = el?.type === "text" && el.containerId ? el.containerId : m.id;
      api.updateScene({ appState: { selectedElementIds: { [target]: true }, selectedGroupIds: {} } as never });
    }
    requestAnimationFrame(() => document.querySelector<HTMLElement>(".excalidraw")?.focus());
  };

  const z = view.z;
  const pad = 4;
  return (
    <>
      {/* The marks on the board. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
        {matches.map((m, i) => (
          <span
            key={m.id}
            className={`absolute rounded-[4px] transition-[box-shadow] ${
              i === current ? "bg-[#ffd43b]/40 shadow-[0_0_0_2px_var(--cobalt)]" : "bg-[#ffd43b]/25"
            }`}
            style={{
              left: (m.x + view.x) * z - pad,
              top: (m.y + view.y) * z - pad,
              width: m.w * z + pad * 2,
              height: m.h * z + pad * 2,
            }}
          />
        ))}
      </div>

      <div className="pointer-events-none fixed inset-x-2 top-[62px] z-40 flex justify-center sm:top-[66px]">
        <div
          role="search"
          aria-label="Find on board"
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            close();
          }}
          className="rise pointer-events-auto w-[min(500px,100%)] rounded-[12px] bg-inst p-1 text-on-inst shadow-inst"
        >
          <div className="flex h-9 items-center gap-1 pl-2">
          <Icon name="search" size={18} className="shrink-0 text-on-inst-muted" />
          <input
            ref={input}
            type="search"
            value={query}
            aria-label="Find words on this board"
            placeholder="Find on board"
            aria-describedby="find-count"
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
              setSaid("");
              const first = findMatches(api, e.target.value, matchCase)[0];
              const el = first && api.getSceneElements().find((x) => x.id === first.id);
              if (el) api.scrollToContent([el], { animate: true, duration: 220 });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                go(current + (e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey) ? -1 : 1));
              }
            }}
            className="h-9 min-w-0 flex-1 bg-transparent px-1.5 text-[15px] text-on-inst outline-none placeholder:text-on-inst-muted [&::-webkit-search-cancel-button]:hidden"
          />
          <span id="find-count" role="status" className="shrink-0 px-1.5 text-[13px] text-on-inst-muted tabular-nums">
            {query.trim() ? (matches.length ? `${current + 1} of ${matches.length}` : "No matches") : ""}
          </span>
          <IconButton tone="inst" icon="matchCase" label="Match capital letters" size={34} on={matchCase} onPress={() => setMatchCase((v) => !v)} />
          {engine && <IconButton tone="inst" icon="replace" label="Replace" size={34} on={replacing} onPress={() => setReplacing((v) => !v)} />}
          <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-inst-rule" />
          <IconButton tone="inst" icon="moveUp" label="Previous match" shortcut={`${SHIFT}Enter`} size={34} isDisabled={matches.length < 2} onPress={() => go(current - 1)} />
          <IconButton tone="inst" icon="moveDown" label="Next match" shortcut="Enter" size={34} isDisabled={matches.length < 2} onPress={() => go(current + 1)} />
          <IconButton tone="inst" icon="close" label="Close" hint={`Find again with ${MOD}F.`} shortcut="Esc" size={34} onPress={close} />
          </div>
          {replacing && engine && (
            <div className="mt-1 flex h-9 items-center gap-1 border-t border-inst-rule pt-1 pl-2">
              <Icon name="replace" size={18} className="shrink-0 text-on-inst-muted" />
              <input
                value={next}
                aria-label="Replace with"
                placeholder="Replace with"
                onChange={(e) => setNext(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    replace(e.ctrlKey || e.metaKey ? matches : matches.slice(current, current + 1));
                  }
                }}
                className="h-9 min-w-0 flex-1 bg-transparent px-1.5 text-[15px] text-on-inst outline-none placeholder:text-on-inst-muted"
              />
              <span role="status" className="shrink-0 px-1.5 text-[13px] text-on-inst-muted">
                {said}
              </span>
              <button type="button" disabled={!matches.length} onClick={() => replace(matches.slice(current, current + 1))} className={word}>
                Replace
              </button>
              <button type="button" disabled={!matches.length} onClick={() => replace(matches)} className={word}>
                Replace all
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
