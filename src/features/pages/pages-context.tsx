"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  between,
  byPosition,
  createPage,
  deletePageForever,
  flattenTree,
  loadPages,
  markOpened,
  movePage,
  pageHref,
  pageTree,
  renamePage,
  restorePage,
  trashPage,
  type BoardPages,
  type Page,
  type PageKind,
} from "./api";

export interface PagesApi extends BoardPages {
  current: Page | null;
  /** May add, rename, move and trash pages (an editor of the whole board). */
  canEdit: boolean;
  /** May delete pages for good. */
  isOwner: boolean;
  navigatorOpen: boolean;
  setNavigatorOpen(open: boolean): void;
  /** F2 on a page: open the navigator with that page's name ready to edit. */
  renamePage(id: string): void;
  renameTarget: string | null;
  clearRenameTarget(): void;
  error: string | null;
  dismissError(): void;
  open(id: string): void;
  create(kind: PageKind, opts?: { parentId?: string | null; title?: string; openIt?: boolean }): Promise<string | null>;
  rename(id: string, title: string): Promise<void>;
  /** Move before/after a sibling, or inside a page (as its last child). */
  move(id: string, target: { into: string | null } | { before: string } | { after: string }): Promise<void>;
  trash(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  deleteForever(id: string): Promise<void>;
  refresh(): Promise<void>;
}

const Ctx = createContext<PagesApi | null>(null);
export const usePages = () => useContext(Ctx);

const message = (e: unknown) => {
  const m = (e as { message?: string; code?: string })?.message ?? "";
  if (/fetch|network/i.test(m)) return "Pages can only be changed while you're online.";
  if ((e as { code?: string })?.code === "42501") return "You can't change the pages of this board.";
  if ((e as { code?: string })?.code === "54000") return "This board has reached its page limit.";
  return "That didn't work. Try again in a moment.";
};

export function PagesProvider({
  initial,
  currentId,
  canEdit,
  isOwner,
  children,
}: {
  initial: BoardPages;
  currentId: string;
  canEdit: boolean;
  isOwner: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  // First what this device had, then the server's answer.
  const [given, setGiven] = useState(initial);
  if (given !== initial) {
    setGiven(initial);
    setState(initial);
  }
  const [navigatorOpen, setOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { boardId } = state;

  const refresh = useCallback(async () => {
    try {
      setState(await loadPages(boardId));
    } catch {
      /* offline: keep what we have */
    }
  }, [boardId]);

  // Others may have added or renamed pages: catch up whenever the navigator opens.
  const setNavigatorOpen = useCallback(
    (open: boolean) => {
      setOpen(open);
      if (open) void refresh();
    },
    [refresh],
  );

  useEffect(() => {
    void markOpened(boardId, currentId);
  }, [boardId, currentId]);

  const open = useCallback((id: string) => router.push(pageHref(boardId, id)), [router, boardId]);

  const attempt = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | null> => {
      setError(null);
      try {
        const r = await fn();
        await refresh();
        return r;
      } catch (e) {
        setError(message(e));
        return null;
      }
    },
    [refresh],
  );

  const api = useMemo<PagesApi>(() => {
    const live = state.pages.filter((p) => !p.deletedAt && !p.embeddedIn);
    const siblings = (parentId: string | null) => live.filter((p) => p.parentId === parentId).sort(byPosition);
    return {
      ...state,
      current: state.pages.find((p) => p.id === currentId) ?? null,
      canEdit,
      isOwner,
      navigatorOpen,
      setNavigatorOpen,
      renameTarget,
      renamePage: (id) => {
        setRenameTarget(id);
        setNavigatorOpen(true);
      },
      clearRenameTarget: () => setRenameTarget(null),
      error,
      dismissError: () => setError(null),
      open,
      refresh,
      async create(kind, opts = {}) {
        const parentId = opts.parentId ?? null;
        const last = siblings(parentId).at(-1);
        const id = await attempt(() => createPage(boardId, kind, { parentId, title: opts.title, position: between(last?.position, undefined) }));
        if (id && opts.openIt !== false) open(id);
        return id;
      },
      rename: (id, title) => attempt(() => renamePage(id, title)).then(() => {}),
      async move(id, target) {
        let parentId: string | null;
        let position: number;
        if ("into" in target) {
          parentId = target.into;
          position = between(siblings(parentId).filter((p) => p.id !== id).at(-1)?.position, undefined);
        } else {
          const anchorId = "before" in target ? target.before : target.after;
          const anchor = live.find((p) => p.id === anchorId);
          if (!anchor) return;
          parentId = anchor.parentId;
          const sibs = siblings(parentId).filter((p) => p.id !== id);
          const i = sibs.findIndex((p) => p.id === anchorId);
          const lo = "before" in target ? sibs[i - 1]?.position : anchor.position;
          const hi = "before" in target ? anchor.position : sibs[i + 1]?.position;
          // Neighbours sharing a position leave no room between them: nudge past the anchor instead.
          position = lo !== undefined && lo === hi ? ("before" in target ? anchor.position - 1e-6 : anchor.position + 1e-6) : between(lo, hi);
        }
        // Optimistic: the tree moves at once, then the server confirms.
        setState((s) => ({ ...s, pages: s.pages.map((p) => (p.id === id ? { ...p, parentId, position } : p)) }));
        await attempt(() => movePage(id, parentId, position));
      },
      async trash(id) {
        const ok = await attempt(() => trashPage(id));
        // Leaving a page you just threw away: go to the board's first page.
        if (ok !== null && (id === currentId || state.pages.find((p) => p.id === currentId)?.parentId === id)) open(boardId);
      },
      restore: (id) => attempt(() => restorePage(id)).then(() => {}),
      deleteForever: (id) => attempt(() => deletePageForever(id)).then(() => {}),
    };
  }, [state, currentId, canEdit, isOwner, navigatorOpen, setNavigatorOpen, renameTarget, error, open, refresh, attempt, boardId]);

  // Ctrl+P finds a page; Ctrl+Alt+↑/↓ steps through them in reading order.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        setNavigatorOpen(true);
      } else if (mod && e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        const order = flattenTree(pageTree(state.pages));
        const i = order.findIndex((n) => n.page.id === currentId);
        const next = order[i + (e.key === "ArrowDown" ? 1 : -1)];
        if (next) open(next.page.id);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [state.pages, currentId, open, setNavigatorOpen]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
