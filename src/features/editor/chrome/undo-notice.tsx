"use client";

import { useSyncExternalStore } from "react";

type Notice = { text: string; undo(): void };
let notice: Notice | null = null;
let timer: number | undefined;
const listeners = new Set<() => void>();
const show = (next: Notice | null) => {
  window.clearTimeout(timer);
  notice = next;
  if (next) timer = window.setTimeout(() => show(null), 8000);
  listeners.forEach((l) => l());
};

/** Says that something was removed and offers it back for a few seconds, instead of asking first. */
export const offerUndo = (text: string, undo: () => void) => show({ text, undo });

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Shows the offer. A modal dialog that removes things needs one of its own, above the board's. */
export function UndoNotice() {
  const n = useSyncExternalStore(subscribe, () => notice, () => null);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[84px] z-50 flex justify-center px-3">
      {n && (
        <div className="rise pointer-events-auto flex min-w-0 items-center gap-2 rounded-[10px] bg-inst py-1 pr-1 pl-4 text-[14px] text-on-inst shadow-inst">
          <span className="min-w-0 truncate">{n.text}</span>
          <button
            type="button"
            onClick={() => {
              show(null);
              n.undo();
            }}
            className="h-9 shrink-0 rounded-[8px] px-3 font-semibold outline-none hover:bg-inst-2 focus-visible:outline-2 focus-visible:outline-cobalt"
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
