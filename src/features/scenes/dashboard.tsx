"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { Button, buttonClass, IconButton, Keys } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Icon, type IconName } from "@/ui/icons";
import { DropMenu, type MenuEntry } from "@/ui/menu";
import { InlineRename } from "@/ui/inline-rename";
import { BOARDS_VIEW_KEY, readPreferences } from "@/lib/preferences";
import { newBoardUrl } from "@/lib/new-board";
import { useTheme } from "@/lib/theme";
import { TOAST_MS } from "@/lib/toast";
import { PromptDialog } from "@/ui/prompt-dialog";
import { segmentClass } from "@/ui/segmented";
import {
  createFolder,
  duplicateScene,
  keptWorkspace,
  loadWorkspace,
  moveFolder,
  moveScenes,
  renameFolder,
  renameScene,
  restoreItems,
  searchScenes,
  trashItems,
  type FolderItem,
  type SceneItem,
  type Workspace,
} from "./api";
import { AppBand, BandSearch } from "./app-band";
import { fillDarkThumbs, keptThumbs, lacksDark, loadThumbs, type Thumb, type Thumbs } from "./thumbnails";
import { buildTree, descendants, flatten, pathTo } from "./folder-tree";

type Sort = "updated" | "name" | "created";
type Pending = null | { kind: "new-folder" } | { kind: "move"; folderIds: string[]; sceneIds: string[] };

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
function ago(iso: string) {
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, "second"],
    [3600, "minute"],
    [86400, "hour"],
    [604800, "day"],
    [2629800, "week"],
    [31557600, "month"],
    [Infinity, "year"],
  ];
  const div = [1, 60, 3600, 86400, 604800, 2629800, 31557600];
  const i = steps.findIndex(([limit]) => Math.abs(s) < limit);
  return rtf.format(Math.round(s / div[i]), steps[i][1]);
}
const dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

const EMPTY: Set<string> = new Set();
/** The offline copy of the app is renewed once each time it is loaded, not on every visit to this page. */
let warmed = false;
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const SORTS: [Sort, string][] = [
  ["updated", "Last edited"],
  ["name", "Name"],
  ["created", "Date created"],
];

export function Dashboard({ userId, email }: { userId: string; email: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const folderId = params.get("folder");
  const view = params.get("view") === "shared" ? "shared" : "mine";

  const [ws, setWs] = useState<Workspace | null>(null);
  const [thumbs, setThumbs] = useState<Thumbs>({});
  const [theme] = useTheme();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; items: SceneItem[] } | null>(null);
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem("drawlith:sort") as Sort | null) ?? readPreferences().boardsSort);
  useEffect(() => localStorage.setItem("drawlith:sort", sort), [sort]);
  const [layout, setLayout] = useState<"grid" | "list">(() => {
    const v = localStorage.getItem(BOARDS_VIEW_KEY) ?? (localStorage.getItem("drawlith:layout") === "list" ? "list" : null);
    return v === "list" || v === "grid" ? v : readPreferences().boardsView;
  });
  useEffect(() => localStorage.setItem(BOARDS_VIEW_KEY, layout), [layout]);
  // Selection belongs to the current view; navigating or searching starts fresh.
  const scope = `${folderId}|${view}|${query}`;
  const [selection, setSelection] = useState<{ scope: string; keys: Set<string> }>({ scope, keys: new Set() });
  const selected = selection.scope === scope ? selection.keys : EMPTY;
  const setSelected = useCallback(
    (next: Set<string> | ((prev: Set<string>) => Set<string>)) =>
      setSelection((cur) => {
        const prev = cur.scope === scope ? cur.keys : EMPTY;
        return { scope, keys: typeof next === "function" ? next(prev) : next };
      }),
    [scope],
  );
  const [pending, setPending] = useState<Pending>(null);
  // Which name is being edited in place ("s:<id>", "f:<id>"); n changes each time renaming starts.
  const [renaming, setRenaming] = useState<{ key: string; n: number } | null>(null);
  const startRename = useCallback((key: string) => setRenaming((r) => ({ key, n: (r?.n ?? 0) + 1 })), []);
  const requestFor = (key: string) => (renaming?.key === key ? renaming.n : 0);
  const [toast, setToast] = useState<{ text: string; ms: number; undo?: () => void } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const latestThumbs = useRef<Thumbs>({});
  const latestScenes = useRef<SceneItem[]>([]);
  const turn = useRef(0);
  const askedAt = useRef(0);
  /** An answer that a later question has overtaken is dropped. */
  const refreshThumbs = useCallback(async (mine: number) => {
    const next = await loadThumbs(latestScenes.current, latestThumbs.current).catch(() => latestThumbs.current);
    if (mine !== turn.current) return;
    latestThumbs.current = next;
    setThumbs(next);
  }, []);
  const refresh = useCallback(async () => {
    const mine = ++turn.current;
    askedAt.current = Date.now();
    const next = await loadWorkspace(userId);
    if (mine !== turn.current) return;
    setWs(next);
    if (next.offline) return;
    latestScenes.current = [...next.scenes, ...next.shared];
    await refreshThumbs(mine);
  }, [userId, refreshThumbs]);

  useEffect(() => {
    let open = true;
    // What this device saw last is up at once; the server's answer replaces it.
    const showKept = async () => {
      const [kept, pictures] = await Promise.all([keptWorkspace(userId), keptThumbs()]);
      if (!open) return;
      // Previews made while this page was away were taken out of what is kept, so they are asked for again.
      latestThumbs.current = pictures;
      setThumbs((shown) => ({ ...shown, ...pictures }));
      if (!kept || !(kept.scenes.length + kept.shared.length + kept.folders.length)) return;
      if (!latestScenes.current.length) latestScenes.current = [...kept.scenes, ...kept.shared];
      setWs((now) => now ?? { ...kept, offline: navigator.onLine === false });
    };
    void showKept()
      .catch(() => {})
      .then(() => (open ? refresh() : undefined));
    const again = () => void refresh();
    const onFocus = () => void (Date.now() - askedAt.current > 5000 && refresh());
    const onThumbnail = (e: Event) => {
      latestThumbs.current = { ...latestThumbs.current };
      delete latestThumbs.current[(e as CustomEvent<string>).detail];
      void refreshThumbs(turn.current);
    };
    window.addEventListener("online", again);
    window.addEventListener("focus", onFocus);
    window.addEventListener("drawlith:thumbnail", onThumbnail);
    return () => {
      open = false;
      window.removeEventListener("drawlith:thumbnail", onThumbnail);
      window.removeEventListener("online", again);
      window.removeEventListener("focus", onFocus);
    };
  }, [userId, refresh, refreshThumbs]);

  // Warm the offline cache with the editor's code while the dashboard is idle.
  useEffect(() => {
    const id = requestIdleCallback(() => {
      void import("@/features/editor/board-editor");
      if (warmed) return;
      warmed = true;
      navigator.serviceWorker?.controller?.postMessage({ type: "warm" });
    });
    return () => cancelIdleCallback(id);
  }, []);

  // Search: server-side (names + text inside boards); names only when offline.
  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    const t = setTimeout(async () => {
      try {
        setFound({ query: q, items: await searchScenes(q) });
      } catch {
        const all = [...(ws?.scenes ?? []), ...(ws?.shared ?? [])];
        setFound({ query: q, items: all.filter((s) => s.name.toLowerCase().includes(q.toLowerCase())) });
      }
    }, 200);
    return () => clearTimeout(t);
  }, [query, ws]);
  const results = useMemo(() => (query.trim() ? (found?.items ?? []) : null), [query, found]);

  const tree = useMemo(() => buildTree(ws?.folders ?? []), [ws]);
  const crumbs = useMemo(() => pathTo(ws?.folders ?? [], folderId), [ws, folderId]);
  const offline = ws?.offline ?? false;

  const sortScenes = useCallback(
    (list: SceneItem[]) =>
      [...list].sort((a, b) =>
        sort === "name"
          ? collator.compare(a.name, b.name)
          : sort === "created"
            ? b.createdAt.localeCompare(a.createdAt)
            : b.updatedAt.localeCompare(a.updatedAt),
      ),
    [sort],
  );

  const visibleFolders: FolderItem[] = useMemo(() => {
    if (results || view === "shared" || !ws) return [];
    return ws.folders.filter((f) => f.parentId === folderId).sort((a, b) => collator.compare(a.name, b.name));
  }, [ws, folderId, view, results]);

  const visibleScenes: SceneItem[] = useMemo(() => {
    if (!ws) return [];
    if (results) {
      const known = new Map([...ws.scenes, ...ws.shared].map((s) => [s.id, s]));
      return results.map((r) => known.get(r.id) ?? r);
    }
    if (view === "shared") return sortScenes(ws.shared);
    return sortScenes(ws.scenes.filter((s) => s.folderId === folderId));
  }, [ws, results, view, folderId, sortScenes]);

  // In the dark theme, boards on view that only have a light preview get theirs, in the background.
  const lacking = theme === "dark" && ws && !offline ? visibleScenes.filter((s) => lacksDark(s, thumbs[s.id])) : [];
  const lackingIds = lacking.map((s) => s.id).join();
  const toFill = useRef(lacking);
  useEffect(() => {
    toFill.current = lacking;
  });
  useEffect(() => {
    if (!lackingIds) return;
    let stopped = false;
    void fillDarkThumbs(toFill.current, userId, () => stopped).catch(() => {});
    return () => {
      stopped = true;
    };
  }, [lackingIds, userId]);

  // The same message again keeps the one showing, and its timer.
  const flash = (text: string, ms = TOAST_MS.info, undo?: () => void) => setToast((t) => (t?.text === text && !undo ? t : { text, ms, undo }));
  useEffect(() => {
    if (!toast || toast.ms === Infinity) return;
    const t = setTimeout(() => setToast(null), toast.ms);
    return () => clearTimeout(t);
  }, [toast]);

  const run = async (fn: () => Promise<unknown>, done?: string, undo?: () => Promise<unknown>) => {
    // A new attempt clears the last one's error.
    setToast((t) => (t?.ms === Infinity ? null : t));
    try {
      await fn();
      if (done) flash(done, undo ? 8000 : undefined, undo && (() => void run(undo, "Restored")));
    } catch {
      if (offline) flash("You're offline. Try again when you're connected.", TOAST_MS.warning);
      else flash("That didn't work. Try again.", TOAST_MS.error);
    }
    await refresh();
  };

  const selectedIds = () => {
    const folderIds: string[] = [];
    const sceneIds: string[] = [];
    for (const key of selected) (key.startsWith("f:") ? folderIds : sceneIds).push(key.slice(2));
    return { folderIds, sceneIds };
  };

  const trash = (folderIds: string[], sceneIds: string[]) => {
    const n = folderIds.length + sceneIds.length;
    return run(() => trashItems(folderIds, sceneIds), n === 1 ? "Moved to the trash" : `Moved ${n} items to the trash`, () => restoreItems(folderIds, sceneIds));
  };

  const trashSelected = () => {
    const { folderIds, sceneIds } = selectedIds();
    if (!folderIds.length && !sceneIds.length) return;
    setSelected(new Set());
    void trash(folderIds, sceneIds);
  };

  const newBoard = useCallback(() => {
    router.push(newBoardUrl(view === "mine" ? folderId : null));
  }, [router, folderId, view]);

  // Keyboard: "/" search, "n" new board, Delete trash, Escape clear.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, select, dialog, [data-select], [role=menu]");
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "n" && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        newBoard();
      } else if ((e.key === "Delete" || e.key === "Backspace") && !typing && selected.size) {
        e.preventDefault();
        trashSelected();
      } else if (e.key === "F2" && !typing) {
        // The focused item, else the one selected, else the folder you're in.
        const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-rename]")?.dataset.rename;
        const key = focused ?? (selected.size === 1 ? [...selected][0] : folderId && view === "mine" ? `f:${folderId}` : null);
        if (key && !offline) {
          e.preventDefault();
          startRename(key);
        }
      } else if (e.key === "Escape" && !typing) {
        setToast((t) => (t?.ms === Infinity ? t : null));
        setSelected(new Set());
      } else if (e.key === "a" && (e.metaKey || e.ctrlKey) && !typing) {
        e.preventDefault();
        setSelected(new Set([...visibleFolders.map((f) => `f:${f.id}`), ...visibleScenes.filter((s) => s.role === "owner").map((s) => `s:${s.id}`)]));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const onDropToFolder = (target: string | null, e: React.DragEvent) => {
    e.preventDefault();
    const data = e.dataTransfer.getData("application/x-drawlith");
    if (!data) return;
    const { folderIds, sceneIds } = JSON.parse(data) as { folderIds: string[]; sceneIds: string[] };
    const blocked = target ? folderIds.some((f) => descendants(ws?.folders ?? [], f).has(target)) : false;
    if (blocked) return flash("A folder can't go inside itself.", TOAST_MS.warning);
    void run(async () => {
      for (const f of folderIds) await moveFolder(f, target);
      if (sceneIds.length) await moveScenes(sceneIds, target);
    }, "Moved");
  };

  const dragPayload = (key: string, e: React.DragEvent) => {
    const keys = selected.has(key) ? [...selected] : [key];
    const payload = {
      folderIds: keys.filter((k) => k.startsWith("f:")).map((k) => k.slice(2)),
      sceneIds: keys.filter((k) => k.startsWith("s:")).map((k) => k.slice(2)),
    };
    e.dataTransfer.setData("application/x-drawlith", JSON.stringify(payload));
    e.dataTransfer.effectAllowed = "move";
  };

  const title = results ? `“${query.trim()}”` : view === "shared" ? "Shared with you" : (crumbs.at(-1)?.name ?? "All boards");
  const summary = results
    ? `${plural(visibleScenes.length, "board")} found`
    : [visibleFolders.length ? plural(visibleFolders.length, "folder") : "", plural(visibleScenes.length, "board")].filter(Boolean).join(", ");
  const boardsIn = (id: string | null) => ws?.scenes.filter((s) => s.folderId === id).length ?? 0;
  const sceneMenu = (s: SceneItem) =>
    s.role === "owner" ? (
      <ItemMenu
        label={`Actions for ${s.name}`}
        disabled={offline}
        items={[
          { id: "rename", label: "Rename", icon: "pen", shortcut: "F2" },
          { id: "duplicate", label: "Duplicate", icon: "duplicate" },
          { id: "move", label: "Move to…", icon: "folder" },
          "separator",
          { id: "trash", label: "Move to trash", icon: "trash", danger: true },
        ]}
        onAction={(k) => {
          if (k === "rename") startRename(`s:${s.id}`);
          if (k === "duplicate") void run(() => duplicateScene(s.id), "Duplicated");
          if (k === "move") setPending({ kind: "move", folderIds: [], sceneIds: [s.id] });
          if (k === "trash") void trash([], [s.id]);
        }}
      />
    ) : undefined;
  const sceneMeta = (s: SceneItem) => (s.localOnly ? "On this device only" : `Edited ${ago(s.updatedAt)}`);
  const folderMenu = (f: FolderItem, label = `Actions for ${f.name}`, visible = false) => (
    <ItemMenu
      label={label}
      visible={visible}
      disabled={offline}
      items={[
        { id: "rename", label: "Rename", icon: "pen", shortcut: "F2" },
        { id: "move", label: "Move to…", icon: "folder" },
        "separator",
        { id: "trash", label: "Move to trash", icon: "trash", danger: true },
      ]}
      onAction={(k) => {
        if (k === "rename") startRename(`f:${f.id}`);
        if (k === "move") setPending({ kind: "move", folderIds: [f.id], sceneIds: [] });
        if (k === "trash") void trash([f.id], []);
      }}
    />
  );

  const folderName = (id: string | null) => (id ? ws?.folders.find((f) => f.id === id)?.name : undefined);
  const topFolder = view === "mine" && !results ? (crumbs[0]?.id ?? null) : undefined;
  const current = !results && view === "mine" ? ws?.folders.find((f) => f.id === folderId) : undefined;
  const selecting = selected.size > 0;
  const empty = ws !== null && visibleFolders.length === 0 && visibleScenes.length === 0;
  const atRoot = !results && view === "mine" && !folderId;
  // At the top level, the board you touched last is the way back in, with the next few beside it.
  const byRecent = atRoot && ws && ws.scenes.length >= 2 ? [...ws.scenes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : [];
  const latest = byRecent[0] ?? null;
  const recent = byRecent.slice(1, 5);
  const canCreate = !results && view === "mine";
  const insideThumbs = (id: string) =>
    (ws?.scenes ?? [])
      .filter((s) => s.folderId === id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 3)
      .map((s) => (thumbs[s.id]?.light ? thumbs[s.id] : null));
  const where = (s: SceneItem) => (s.role === "owner" ? (folderName(s.folderId) ?? "All boards") : "Shared with you");
  const renameScene_ = (s: SceneItem) => (name: string) => void run(() => renameScene(s.id, name));
  const card = (s: SceneItem) => (
    <BoardCard
      key={s.id}
      scene={s}
      renameRequest={requestFor(`s:${s.id}`)}
      onRename={renameScene_(s)}
      meta={results ? `${where(s)} · ${sceneMeta(s)}` : sceneMeta(s)}
      thumb={thumbs[s.id]}
      selected={selected.has(`s:${s.id}`)}
      selecting={selecting}
      onToggle={() => toggle(`s:${s.id}`)}
      onDragStart={s.role === "owner" ? (e) => dragPayload(`s:${s.id}`, e) : undefined}
      menu={sceneMenu(s)}
    />
  );

  return (
    <div className="flex min-h-dvh flex-col bg-table">
      <AppBand email={email} onNew={newBoard} search={<BandSearch value={query} onChange={setQuery} inputRef={searchRef} />} />

      <div className="mx-auto flex w-full max-w-[1600px] flex-1">
        {/* The folder tree: where everything lives. Drop boards on a folder to move them there. */}
        <nav aria-label="Folders" className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-64 shrink-0 flex-col py-6 pr-3 pl-4 lg:flex">
          <TreeLink href="/" icon="boards" active={topFolder === null && !folderId} count={ws?.scenes.length} onDrop={(e) => onDropToFolder(null, e)}>
            All boards
          </TreeLink>
          {(ws?.shared.length ?? 0) > 0 && (
            <TreeLink href="/?view=shared" icon="user" active={view === "shared" && !results} count={ws?.shared.length}>
              Shared with you
            </TreeLink>
          )}
          <div className="mt-6 mb-1 flex h-8 items-center justify-between pl-2">
            <h2 className="text-[13px] font-semibold text-muted">Folders</h2>
            <IconButton icon="plus" label="New folder" hint="Inside the folder you're in." size={30} tooltip="right" isDisabled={offline} onPress={() => setPending({ kind: "new-folder" })} />
          </div>
          <div className="-mr-1 min-h-0 flex-1 overflow-y-auto pr-1">
            {tree.length ? (
              <FolderTree
                nodes={tree}
                activeId={view === "mine" && !results ? folderId : null}
                openPath={crumbs.map((c) => c.id)}
                count={boardsIn}
                onDrop={onDropToFolder}
                renameRequest={(id) => requestFor(`t:${id}`)}
                onRename={(id, name) => void run(() => renameFolder(id, name))}
              />
            ) : (
              <p className="px-2 py-1 text-[13px] leading-5 text-muted">Folders keep related boards together. Make one with +.</p>
            )}
          </div>
          <div className="border-t border-ink/[0.08] pt-3">
            <TreeLink href="/trash" icon="trash" active={false}>
              Trash
            </TreeLink>
          </div>
        </nav>

        <div className="min-w-0 flex-1">
          {/* Narrow screens: places as a row of tabs instead of the tree. */}
          <nav aria-label="Places" className="border-b border-rule lg:hidden">
            <div className="flex items-center gap-1 overflow-x-auto px-3 [scrollbar-width:none] sm:px-5">
              <Place href="/" icon="boards" active={topFolder === null} onDrop={(e) => onDropToFolder(null, e)}>
                All boards
              </Place>
              {tree.map((n) => (
                <Place key={n.id} href={`/?folder=${n.id}`} icon="folder" active={topFolder === n.id} onDrop={(e) => onDropToFolder(n.id, e)}>
                  {n.name}
                </Place>
              ))}
              {(ws?.shared.length ?? 0) > 0 && (
                <Place href="/?view=shared" icon="user" active={view === "shared" && !results}>
                  Shared
                </Place>
              )}
              <Place href="/trash" icon="trash" active={false}>
                Trash
              </Place>
            </div>
          </nav>

          <div className="flex flex-wrap items-end gap-x-6 gap-y-3 px-4 pt-8 pb-6 sm:px-6 lg:px-10">
            <div className="min-w-0 flex-1">
              {crumbs.length > 0 && !results && view === "mine" && (
                <p className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[14px] text-muted">
                  <Link href="/" className="hover:text-ink hover:underline">
                    All boards
                  </Link>
                  {crumbs.slice(0, -1).map((c) => (
                    <span key={c.id} className="flex items-center gap-1.5">
                      <Icon name="next" size={14} />
                      <Link href={`/?folder=${c.id}`} className="hover:text-ink hover:underline">
                        {c.name}
                      </Link>
                    </span>
                  ))}
                  <Icon name="next" size={14} />
                </p>
              )}
              <h1 className="display text-[34px] leading-[40px] [overflow-wrap:anywhere]">
                {results && <span className="text-muted">Results for </span>}
                {current ? (
                  <InlineRename value={current.name} label="Folder name" request={requestFor(`f:${current.id}`)} canRename={!offline} onCommit={(name) => void run(() => renameFolder(current.id, name))} />
                ) : (
                  title
                )}
              </h1>
              <p className="mt-1.5 h-5 text-[14px] text-muted">{ws && !(empty && atRoot) ? summary : ""}</p>
            </div>
            <div className="flex items-center gap-1">
              {current && folderMenu(current, `Actions for the folder ${current.name}`, true)}
              {view === "mine" && !results && (
                <AriaButton
                  isDisabled={offline}
                  onPress={() => setPending({ kind: "new-folder" })}
                  className="flex h-9 items-center gap-1.5 rounded-[8px] px-3 text-[14px] whitespace-nowrap data-[disabled]:opacity-40 data-[hovered]:bg-paper-2 lg:hidden"
                >
                  <Icon name="plus" size={16} />
                  New folder
                </AriaButton>
              )}
              {!results && (
                <DropMenu
                  label="Sort boards"
                  trigger={
                    <AriaButton className="flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] px-3 text-[14px] data-[hovered]:bg-ink/[0.05] aria-expanded:bg-ink/[0.05]">
                      <span className="text-muted">Sort</span>
                      <span className="font-medium">{SORTS.find(([s]) => s === sort)?.[1]}</span>
                      <Icon name="down" size={16} className="text-muted" />
                    </AriaButton>
                  }
                  items={SORTS.map(([id, label]) => ({ id, label, selected: id === sort }))}
                  onAction={(id) => setSort(id as Sort)}
                />
              )}
              <div role="group" aria-label="Layout" className="ml-1 flex rounded-[8px] bg-ink/[0.05] p-0.5">
                {(["grid", "list"] as const).map((l) => (
                  <AriaButton
                    key={l}
                    aria-label={l === "grid" ? "Show as cards" : "Show as a list"}
                    aria-pressed={layout === l}
                    onPress={() => setLayout(l)}
                    className={`grid h-8 w-9 place-items-center rounded-[6px] ${
                      segmentClass(layout === l)
                    }`}
                  >
                    <Icon name={l === "grid" ? "boards" : "list"} size={18} />
                  </AriaButton>
                ))}
              </div>
            </div>
          </div>

          {offline && (
            <p role="status" className="mx-4 mb-5 flex items-center gap-3 rounded-[10px] bg-paper px-4 py-3 text-[14px] shadow-[0_0_0_1px_var(--rule)] sm:mx-6 lg:mx-10">
              <Icon name="cloudOff" size={18} className="shrink-0 text-muted" />
              You&apos;re offline. Boards you&apos;ve opened on this device still work, and new boards sync later. Folders need a connection.
            </p>
          )}

          <main className="space-y-10 px-4 pb-28 sm:px-6 lg:px-10">
            {ws === null ? (
              <Skeleton />
            ) : empty && atRoot ? (
              <FirstBoard onNew={newBoard} />
            ) : empty && !folderId ? (
              <EmptyState query={results ? query.trim() : null} shared={view === "shared"} />
            ) : (
              <>
                {latest && (
                  <section aria-labelledby="continue-h" className="flex flex-col gap-6 md:flex-row">
                    <Link
                      href={`/board?id=${latest.id}`}
                      tabIndex={-1}
                      aria-hidden="true"
                      className="sheet block aspect-[16/10] w-full shrink-0 rounded-[12px]! md:w-[min(52%,600px)]"
                    >
                      <Preview thumb={thumbs[latest.id]} local={latest.localOnly} />
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <h2 id="continue-h" className="text-[13px] font-semibold text-muted">
                        Continue where you left off
                      </h2>
                      <p className="display mt-1.5 text-[26px] leading-[32px] [overflow-wrap:anywhere]">{latest.name}</p>
                      <p className="mt-1.5 text-[14px] text-muted">
                        {sceneMeta(latest)}
                        {latest.folderId ? `, in ${folderName(latest.folderId)}` : ""}
                      </p>
                      <Link href={`/board?id=${latest.id}`} className={buttonClass("primary", "md", "mt-5 self-start")}>
                        Open {latest.name}
                        <Icon name="next" size={16} />
                      </Link>
                      {recent.length > 0 && (
                        <div className="mt-auto pt-8">
                          <h3 className="mb-1 text-[13px] font-semibold text-muted">Also recent</h3>
                          <ul className="-mx-2">
                            {recent.map((r) => (
                              <li key={r.id}>
                                <Link
                                  href={`/board?id=${r.id}`}
                                  className="flex items-center gap-3 rounded-[10px] p-2 hover:bg-ink/[0.04]"
                                >
                                  <span className="sheet h-10 w-14 shrink-0 rounded-[6px]!">
                                    <Preview thumb={thumbs[r.id]} compact />
                                  </span>
                                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{r.name}</span>
                                  <span className="shrink-0 text-[13px] text-muted">{ago(r.updatedAt)}</span>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </section>
                )}
                {visibleFolders.length > 0 && (
                  <section aria-labelledby="folders-h">
                    <h2 id="folders-h" className="mb-3 text-[15px] font-semibold">
                      Folders
                    </h2>
                    <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
                      {visibleFolders.map((f) => (
                        <FolderTile
                          key={f.id}
                          folder={f}
                          count={boardsIn(f.id) + ws.folders.filter((c) => c.parentId === f.id).length}
                          thumbs={insideThumbs(f.id)}
                          selected={selected.has(`f:${f.id}`)}
                          selecting={selecting}
                          onToggle={() => toggle(`f:${f.id}`)}
                          onDragStart={(e) => dragPayload(`f:${f.id}`, e)}
                          onDrop={(e) => onDropToFolder(f.id, e)}
                          menu={folderMenu(f)}
                          renameRequest={requestFor(`f:${f.id}`)}
                          onRename={(name) => void run(() => renameFolder(f.id, name))}
                        />
                      ))}
                    </ul>
                  </section>
                )}
                <section aria-labelledby="boards-h">
                  <h2 id="boards-h" className={latest || visibleFolders.length ? "mb-3 text-[15px] font-semibold" : "sr-only"}>
                    {results ? "Boards found" : "Boards"}
                  </h2>
                  {results && visibleScenes.length === 0 ? (
                    <EmptyState query={query.trim()} shared={false} />
                  ) : layout === "grid" ? (
                    <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-5 gap-y-7">
                      {canCreate && <NewBoardTile onNew={newBoard} inFolder={!!folderId} />}
                      {visibleScenes.map((s) => card(s))}
                    </ul>
                  ) : visibleScenes.length === 0 ? null : (
                    <ul className="divide-y divide-rule overflow-hidden rounded-[10px] bg-paper shadow-[0_0_0_1px_var(--rule)]">
                      {visibleScenes.map((s) => (
                        <BoardRow
                          key={s.id}
                          scene={s}
                          renameRequest={requestFor(`s:${s.id}`)}
                          onRename={renameScene_(s)}
                          meta={sceneMeta(s)}
                          where={results ? where(s) : undefined}
                          created={dateFmt.format(new Date(s.createdAt))}
                          thumb={thumbs[s.id]}
                          selected={selected.has(`s:${s.id}`)}
                          selecting={selecting}
                          onToggle={() => toggle(`s:${s.id}`)}
                          onDragStart={s.role === "owner" ? (e) => dragPayload(`s:${s.id}`, e) : undefined}
                          menu={sceneMenu(s)}
                        />
                      ))}
                    </ul>
                  )}
                  {/* The tile that starts a board is only in the wide grid. */}
                  {empty && folderId && !results && (
                    <div className={layout === "grid" ? "sm:hidden" : ""}>
                      <p className="text-[15px] text-muted">This folder is empty.</p>
                      <Button className="mt-4" icon="plus" onClick={newBoard}>
                        New board here
                      </Button>
                    </div>
                  )}
                </section>
              </>
            )}
          </main>
        </div>
      </div>

      {/* Bulk actions and messages are instruments, floating at the bottom like the board's tray. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex flex-col items-center gap-2 px-3">
        {toast && (
          <div role={toast.ms === Infinity ? "alert" : "status"} className="rise flex items-center gap-2 rounded-[10px] bg-inst px-4 py-2.5 text-[14px] text-on-inst shadow-inst">
            {toast.text}
            {toast.undo && (
              <AriaButton
                onPress={() => {
                  setToast(null);
                  toast.undo?.();
                }}
                className="pointer-events-auto -my-1 -mr-2 h-8 rounded-[8px] px-2.5 font-semibold data-[hovered]:bg-inst-2"
              >
                Undo
              </AriaButton>
            )}
            {toast.ms === Infinity && (
              <IconButton tone="inst" icon="close" label="Dismiss" tooltip="top" size={28} className="pointer-events-auto -my-1 -mr-2" onPress={() => setToast(null)} />
            )}
          </div>
        )}
        {selecting && (
          <div role="toolbar" aria-label="Selected items" className="rise pointer-events-auto flex max-w-full items-center gap-1 rounded-[12px] bg-inst p-1.5 pl-4 text-[14px] text-on-inst shadow-inst">
            <span className="mr-2 font-semibold whitespace-nowrap tabular-nums">{selected.size} selected</span>
            <AriaButton isDisabled={offline} onPress={() => setPending({ kind: "move", ...selectedIds() })} className={bulkButton}>
              <Icon name="folder" size={18} />
              Move to…
            </AriaButton>
            <AriaButton isDisabled={offline} onPress={trashSelected} className={bulkButton}>
              <Icon name="trash" size={18} />
              Move to trash
            </AriaButton>
            <span aria-hidden="true" className="mx-1 h-6 w-px bg-inst-rule" />
            <IconButton tone="inst" icon="close" label="Clear selection" shortcut="Esc" tooltip="top" size={36} onPress={() => setSelected(new Set())} />
          </div>
        )}
      </div>

      {pending?.kind === "new-folder" && (
        <PromptDialog
          title={current ? `New folder in ${current.name}` : "New folder"}
          label="Folder name"
          submitLabel="Create folder"
          onClose={() => setPending(null)}
          onSubmit={async (name) => {
            await createFolder(name, view === "mine" ? folderId : null);
            await refresh();
          }}
        />
      )}
      {pending?.kind === "move" && ws && (
        <MoveDialog
          folders={ws.folders}
          moving={pending.folderIds}
          onClose={() => setPending(null)}
          onMove={async (target) => {
            setSelected(new Set());
            await run(async () => {
              for (const f of pending.folderIds) await moveFolder(f, target);
              if (pending.sceneIds.length) await moveScenes(pending.sceneIds, target);
            }, "Moved");
            setPending(null);
          }}
        />
      )}
    </div>
  );
}

const bulkButton =
  "flex h-9 items-center gap-2 rounded-[8px] px-3 font-medium whitespace-nowrap data-[disabled]:opacity-40 data-[hovered]:bg-inst-2";

/** Drag-and-drop target behaviour shared by the tree, tabs and folder tiles. */
function useDropTarget(onDrop?: (e: React.DragEvent) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    props: onDrop
      ? {
          onDragOver: (e: React.DragEvent) => {
            e.preventDefault();
            setOver(true);
          },
          onDragLeave: () => setOver(false),
          onDrop: (e: React.DragEvent) => {
            setOver(false);
            onDrop(e);
          },
        }
      : {},
  };
}

function TreeLink({
  href,
  icon,
  active,
  count,
  children,
  onDrop,
}: {
  href: string;
  icon: IconName;
  active: boolean;
  count?: number;
  children: ReactNode;
  onDrop?(e: React.DragEvent): void;
}) {
  const drop = useDropTarget(onDrop);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      {...drop.props}
      className={`flex h-9 items-center gap-2.5 rounded-[8px] px-2 text-[14px] ${
        drop.over ? "bg-cobalt-soft text-cobalt" : active ? "bg-ink/[0.08] font-semibold" : "hover:bg-ink/[0.05]"
      }`}
    >
      <Icon name={icon} size={18} className={active ? "" : "text-muted"} />
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {count !== undefined && count > 0 && <span className="text-[13px] text-muted tabular-nums">{count}</span>}
    </Link>
  );
}

const OPEN_KEY = "drawlith:open-folders";

/** Nested folders, each one opening to show its own; the path to where you are is always open. */
function FolderTree({
  nodes,
  activeId,
  openPath,
  count,
  onDrop,
  renameRequest,
  onRename,
}: {
  nodes: ReturnType<typeof buildTree>;
  activeId: string | null;
  openPath: string[];
  count(id: string): number;
  onDrop(target: string, e: React.DragEvent): void;
  renameRequest(id: string): number;
  onRename(id: string, name: string): void;
}) {
  const [open, setOpen] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(OPEN_KEY) ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  });
  const flip = (id: string, to: boolean) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (to) next.add(id);
      else next.delete(id);
      localStorage.setItem(OPEN_KEY, JSON.stringify([...next]));
      return next;
    });
  const isOpen = (id: string) => open.has(id) || openPath.slice(0, -1).includes(id) || (openPath.at(-1) === id && open.has(id));
  const render = (list: ReturnType<typeof buildTree>, depth: number): ReactNode => (
    <ul role={depth ? "group" : undefined} className={depth ? "relative ml-[17px] border-l border-rule pl-1.5" : ""}>
      {list.map((n) => (
        <TreeNode key={n.id} id={n.id} name={n.name} active={activeId === n.id} count={count(n.id)} hasKids={n.children.length > 0} open={isOpen(n.id)} onFlip={(to) => flip(n.id, to)} onDrop={(e) => onDrop(n.id, e)} renameRequest={renameRequest(n.id)} onRename={(name) => onRename(n.id, name)}>
          {n.children.length > 0 && isOpen(n.id) && render(n.children, depth + 1)}
        </TreeNode>
      ))}
    </ul>
  );
  return render(nodes, 0);
}

function TreeNode({
  id,
  name,
  active,
  count,
  hasKids,
  open,
  onFlip,
  onDrop,
  children,
  renameRequest,
  onRename,
}: {
  renameRequest: number;
  onRename(name: string): void;
  id: string;
  name: string;
  active: boolean;
  count: number;
  hasKids: boolean;
  open: boolean;
  onFlip(to: boolean): void;
  onDrop(e: React.DragEvent): void;
  children?: ReactNode;
}) {
  const drop = useDropTarget(onDrop);
  const nameClick = useNameClick(`/?folder=${id}`);
  return (
    <li>
      <div {...drop.props} className={`group flex h-9 items-center rounded-[8px] transition-colors ${drop.over ? "bg-cobalt-soft text-cobalt" : active ? "bg-ink/[0.08]" : "hover:bg-hover"}`}>
        {hasKids ? (
          <button
            type="button"
            aria-label={open ? `Close ${name}` : `Open ${name}`}
            aria-expanded={open}
            onClick={() => onFlip(!open)}
            className="grid size-7 shrink-0 place-items-center rounded-[6px] text-muted hover:text-ink"
          >
            <Icon name="next" size={14} className={`transition-transform ${open ? "rotate-90" : ""}`} />
          </button>
        ) : (
          <span className="w-7 shrink-0" />
        )}
        <Link
          href={`/?folder=${id}`}
          aria-current={active ? "page" : undefined}
          data-rename={`t:${id}`}
          onClick={nameClick.onClick}
          onDoubleClickCapture={nameClick.onDoubleClickCapture}
          className={`flex h-full min-w-0 flex-1 items-center gap-2 rounded-[8px] pr-2 text-[14px] ${active ? "font-semibold" : ""}`}
        >
          <Icon name="folder" size={18} className={active ? "" : "text-muted"} />
          <span data-name className="min-w-0 flex-1 truncate">
            <InlineRename value={name} label="Folder name" request={renameRequest} onCommit={onRename} className="block truncate" inputClassName="mx-0 text-[14px]" />
          </span>
          {count > 0 && <span className="text-[13px] font-normal text-muted tabular-nums">{count}</span>}
        </Link>
      </div>
      {children}
    </li>
  );
}

/** A place on narrow screens: a tab you can also drop boards on. */
function Place({ href, icon, active, children, onDrop }: { href: string; icon: IconName; active: boolean; children: ReactNode; onDrop?(e: React.DragEvent): void }) {
  const drop = useDropTarget(onDrop);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      {...drop.props}
      className={`relative flex h-12 shrink-0 items-center gap-2 px-2.5 text-[14px] whitespace-nowrap focus-inset ${
        drop.over ? "bg-cobalt-soft text-cobalt" : active ? "font-semibold text-ink" : "text-muted hover:text-ink"
      }`}
    >
      <Icon name={icon} size={18} />
      {children}
      {active && <span aria-hidden="true" className="absolute inset-x-2.5 -bottom-px h-[2px] rounded-full bg-ink" />}
    </Link>
  );
}

/**
 * A name inside a link that you can double-click to rename: a single click on the name still
 * opens, a moment later; the rest of the card opens at once.
 */
function useNameClick(href: string) {
  const router = useRouter();
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    onClick(e: React.MouseEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      if (!(e.target as HTMLElement).closest("[data-name]")) return;
      e.preventDefault();
      clearTimeout(timer.current);
      if (e.detail === 1) timer.current = window.setTimeout(() => router.push(href), 240);
    },
    onDoubleClickCapture: () => clearTimeout(timer.current),
  };
}

/** Ctrl/⌘/Shift-click selects instead of opening. */
const selectClick = (onToggle: () => void) => (e: React.MouseEvent) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) {
    e.preventDefault();
    onToggle();
  }
};

function Check({ label, on, selecting, onToggle, className = "" }: { label: string; on: boolean; selecting: boolean; onToggle(): void; className?: string }) {
  return (
    <label
      className={`grid size-8 cursor-pointer place-items-center rounded-[8px] ${
        on || selecting ? "" : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
      } ${className}`}
    >
      <span className="sr-only">Select {label}</span>
      <input type="checkbox" checked={on} onChange={onToggle} />
    </label>
  );
}

/** A board's drawing on its sheet, or a quiet note about why there isn't one yet. */
function Preview({ thumb, compact = false, local = false }: { thumb?: Thumb | null; compact?: boolean; local?: boolean }) {
  const picture = (src: string, when = "") => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" loading="lazy" className={`absolute inset-0 size-full object-contain ${compact ? "p-1" : "p-[7%]"} ${when}`} />
  );
  return (
    <span className="sheet-face relative grid size-full place-items-center">
      {/* One that isn't shown isn't loaded either. */}
      {thumb?.light ? (
        <>
          {picture(thumb.light, thumb.dark && "dark:hidden")}
          {thumb.dark && picture(thumb.dark, "hidden dark:block")}
        </>
      ) : compact ? null : (
        <span className="px-4 text-center text-[13px] text-[#868e96]">{local ? "Preview after it syncs" : "Preview after your next edit"}</span>
      )}
    </span>
  );
}

function BoardCard({
  scene,
  meta,
  thumb,
  selected,
  selecting,
  onToggle,
  onDragStart,
  menu,
  renameRequest,
  onRename,
}: {
  scene: SceneItem;
  meta: string;
  thumb?: Thumb;
  selected: boolean;
  selecting: boolean;
  onToggle(): void;
  onDragStart?(e: React.DragEvent): void;
  menu?: ReactNode;
  renameRequest: number;
  onRename(name: string): void;
}) {
  const href = `/board?id=${scene.id}`;
  const name = useNameClick(href);
  const [editing, setEditing] = useState(false);
  const owner = scene.role === "owner";
  return (
    <li className="group relative" draggable={!!onDragStart && !editing} onDragStart={onDragStart}>
      <Link
        href={href}
        data-rename={owner ? `s:${scene.id}` : undefined}
        onClick={(e) => {
          if (owner) selectClick(onToggle)(e);
          name.onClick(e);
        }}
        onDoubleClickCapture={name.onDoubleClickCapture}
        className="block rounded-[12px]"
      >
        <span className={`sheet block aspect-[4/3] ${selected ? "shadow-[0_0_0_2px_var(--cobalt)]!" : ""}`}>
          <Preview thumb={thumb} local={scene.localOnly} />
        </span>
        <span className="block px-0.5 pt-2.5">
          <span data-name className="block min-w-0">
            <InlineRename
              value={scene.name}
              label="Board name"
              canRename={owner}
              request={renameRequest}
              onCommit={onRename}
              onEditingChange={setEditing}
              className="block truncate text-[14.5px] leading-5 font-semibold"
              inputClassName="text-[14.5px] leading-5 font-semibold"
            />
          </span>
          <span className="mt-0.5 block truncate text-[13px] leading-[18px] text-muted">
            {meta}
            {scene.role !== "owner" && `, ${scene.role === "viewer" ? "can view" : "can edit"}`}
          </span>
        </span>
      </Link>
      {owner && <Check label={scene.name} on={selected} selecting={selecting} onToggle={onToggle} className="absolute top-2 left-2 bg-paper shadow-[0_0_0_1px_var(--rule)]" />}
      {menu && <div className="absolute top-2 right-2 rounded-[8px] bg-paper shadow-[0_0_0_1px_var(--rule)] opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-[[aria-expanded=true]]:opacity-100 [@media(hover:none)]:opacity-100">{menu}</div>}
    </li>
  );
}

/** A blank sheet at the head of the grid: where a new board begins. */
function NewBoardTile({ onNew, inFolder }: { onNew(): void; inFolder: boolean }) {
  return (
    <li className="max-sm:hidden">
      <AriaButton
        onPress={onNew}
        className="group flex w-full flex-col text-left"
      >
        <span className="grid aspect-[4/3] w-full place-items-center rounded-[10px] border border-dashed border-rule-strong text-muted transition-colors group-data-[hovered]:border-ink/40 group-data-[hovered]:bg-paper group-data-[hovered]:text-ink">
          <span className="grid size-11 place-items-center rounded-full bg-ink/[0.06] group-data-[hovered]:bg-ink group-data-[hovered]:text-paper">
            <Icon name="plus" size={20} />
          </span>
        </span>
        <span className="flex items-center justify-between gap-2 px-0.5 pt-2.5">
          <span>
            <span className="block text-[14.5px] leading-5 font-semibold">New board</span>
            <span className="mt-0.5 block text-[13px] leading-[18px] text-muted">{inFolder ? "In this folder" : "A blank, endless sheet"}</span>
          </span>
          <Keys combo="N" />
        </span>
      </AriaButton>
    </li>
  );
}

function FolderTile({
  folder,
  count,
  thumbs,
  selected,
  selecting,
  onToggle,
  onDragStart,
  onDrop,
  menu,
  renameRequest,
  onRename,
}: {
  folder: FolderItem;
  renameRequest: number;
  onRename(name: string): void;
  count: number;
  thumbs: (Thumb | null)[];
  selected: boolean;
  selecting: boolean;
  onToggle(): void;
  onDragStart(e: React.DragEvent): void;
  onDrop(e: React.DragEvent): void;
  menu: ReactNode;
}) {
  const drop = useDropTarget(onDrop);
  const name = useNameClick(`/?folder=${folder.id}`);
  const [editing, setEditing] = useState(false);
  return (
    <li className="group relative" draggable={!editing} onDragStart={onDragStart} {...drop.props}>
      <Link
        href={`/?folder=${folder.id}`}
        onClick={(e) => {
          selectClick(onToggle)(e);
          name.onClick(e);
        }}
        onDoubleClickCapture={name.onDoubleClickCapture}
        data-rename={`f:${folder.id}`}
        className={`flex h-[68px] items-center gap-3 rounded-[12px] border bg-paper pr-20 pl-3 transition-[border-color,background-color,box-shadow] duration-150 ${
          drop.over ? "border-cobalt bg-cobalt-soft" : selected ? "border-cobalt shadow-[0_0_0_1px_var(--cobalt)]" : "border-rule hover:border-rule-strong hover:bg-paper-2"
        }`}
      >
        {/* A folder, with the latest boards inside it peeking out. */}
        <span aria-hidden="true" className="relative h-10 w-12 shrink-0">
          {thumbs.slice(0, 2).map((t, i) =>
            t ? (
              <span key={i} className="sheet absolute top-0 h-7 w-9 rounded-[4px]!" style={{ left: 4 + i * 6, transform: `rotate(${i ? 5 : -4}deg)` }}>
                <Preview thumb={t} compact />
              </span>
            ) : null,
          )}
          <svg viewBox="0 0 48 40" className="absolute inset-x-0 bottom-0 h-[30px] w-12 text-paper-3 drop-shadow-[0_-1px_0_var(--rule-strong)]">
            <path d="M3 9a4 4 0 0 1 4-4h10.5a4 4 0 0 1 3 1.4L23 9h18a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" fill="currentColor" />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span data-name className="block min-w-0">
            <InlineRename value={folder.name} label="Folder name" request={renameRequest} onCommit={onRename} onEditingChange={setEditing} className="block truncate text-[14.5px] leading-5 font-semibold" inputClassName="text-[14.5px] leading-5 font-semibold" />
          </span>
          <span className="mt-0.5 block text-[13px] leading-[18px] text-muted">{count ? plural(count, "item") : "Empty"}</span>
        </span>
      </Link>
      <Check label={folder.name} on={selected} selecting={selecting} onToggle={onToggle} className="absolute top-1/2 right-11 -translate-y-1/2" />
      <div className="absolute top-1/2 right-2 -translate-y-1/2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-[[aria-expanded=true]]:opacity-100 [@media(hover:none)]:opacity-100">{menu}</div>
    </li>
  );
}

function BoardRow({
  scene,
  meta,
  where,
  created,
  thumb,
  selected,
  selecting,
  onToggle,
  onDragStart,
  menu,
  renameRequest,
  onRename,
}: {
  renameRequest: number;
  onRename(name: string): void;
  scene: SceneItem;
  meta: string;
  where?: string;
  created: string;
  thumb?: Thumb;
  selected: boolean;
  selecting: boolean;
  onToggle(): void;
  onDragStart?(e: React.DragEvent): void;
  menu?: ReactNode;
}) {
  const href = `/board?id=${scene.id}`;
  const name = useNameClick(href);
  const [editing, setEditing] = useState(false);
  const owner = scene.role === "owner";
  return (
    <li draggable={!!onDragStart && !editing} onDragStart={onDragStart} className={`group flex min-h-16 items-center gap-2 px-2 transition-colors ${selected ? "bg-cobalt-soft" : "hover:bg-paper-2"}`}>
      {owner ? <Check label={scene.name} on={selected} selecting={selecting} onToggle={onToggle} /> : <span className="w-8 shrink-0" />}
      <Link
        href={href}
        data-rename={owner ? `s:${scene.id}` : undefined}
        onClick={(e) => {
          if (owner) selectClick(onToggle)(e);
          name.onClick(e);
        }}
        onDoubleClickCapture={name.onDoubleClickCapture}
        className="flex min-w-0 flex-1 items-center gap-4 self-stretch rounded-[8px] py-2"
      >
        <span className="sheet h-11 w-14 shrink-0 rounded-[6px]!">
          <Preview thumb={thumb} compact />
        </span>
        <span className="min-w-0 flex-1">
          <span data-name className="block min-w-0">
            <InlineRename
              value={scene.name}
              label="Board name"
              canRename={owner}
              request={renameRequest}
              onCommit={onRename}
              onEditingChange={setEditing}
              className="block truncate text-[15px] font-semibold"
              inputClassName="text-[15px] font-semibold"
            />
          </span>
          <span className="block truncate text-[13px] text-muted">
            {where && `${where} · `}
            {meta}
          </span>
        </span>
        <span className="hidden w-32 shrink-0 text-[13px] text-muted md:block">Created {created}</span>
      </Link>
      <div className="w-9 shrink-0">{menu}</div>
    </li>
  );
}

function ItemMenu({
  label,
  items,
  onAction,
  disabled,
  visible,
}: {
  label: string;
  items: MenuEntry[];
  onAction(key: string): void;
  disabled?: boolean;
  /** Always shown, not only on hover. */
  visible?: boolean;
}) {
  return (
    <DropMenu
      label={label}
      items={items}
      onAction={onAction}
      trigger={
        <AriaButton
          aria-label={label}
          isDisabled={disabled}
          className={`grid size-8 place-items-center rounded-[8px] text-muted aria-expanded:opacity-100 data-[disabled]:hidden data-[focus-visible]:opacity-100 data-[hovered]:bg-paper-3 data-[hovered]:text-ink ${
            visible ? "size-9" : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
          }`}
        >
          <Icon name="more" size={18} />
        </AriaButton>
      }
    />
  );
}

function MoveDialog({
  folders,
  moving,
  onMove,
  onClose,
}: {
  folders: FolderItem[];
  moving: string[];
  onMove(target: string | null): void;
  onClose(): void;
}) {
  const blocked = useMemo(() => {
    const out = new Set<string>();
    for (const id of moving) descendants(folders, id).forEach((d) => out.add(d));
    return out;
  }, [folders, moving]);
  const options = flatten(buildTree(folders)).filter((f) => !blocked.has(f.id));
  const row = "flex h-10 w-full items-center gap-2.5 truncate rounded-[8px] pr-3 text-left text-[14px] hover:bg-paper-2 focus-visible:bg-paper-2";
  return (
    <Dialog title="Move to" description="Choose where these should live." size="sm" onClose={onClose}>
      <ul className="-mx-2 max-h-[50vh] overflow-auto">
        <li>
          <button type="button" className={row} style={{ paddingLeft: 10 }} onClick={() => onMove(null)}>
            <Icon name="boards" size={18} className="text-muted" />
            All boards
          </button>
        </li>
        {options.map((f) => (
          <li key={f.id}>
            <button type="button" className={row} style={{ paddingLeft: 10 + (f.depth + 1) * 18 }} onClick={() => onMove(f.id)}>
              <Icon name="folder" size={18} className="shrink-0 text-muted" />
              <span className="truncate">{f.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

function Skeleton() {
  return (
    <ul aria-busy="true" aria-label="Loading boards" className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-5 gap-y-7">
      {Array.from({ length: 8 }, (_, i) => (
        <li key={i} className="animate-pulse">
          <div className="aspect-[4/3] rounded-[10px] bg-ink/[0.05]" />
          <div className="mt-3 h-3.5 w-2/3 rounded-full bg-ink/[0.06]" />
          <div className="mt-2 h-3 w-1/3 rounded-full bg-ink/[0.05]" />
        </li>
      ))}
    </ul>
  );
}

/**
 * Before the first board: one large blank sheet with a few strokes drawing themselves once, the
 * marks a board makes, ending with your pen (cobalt). The sheet itself is the button.
 */
function FirstBoard({ onNew }: { onNew(): void }) {
  return (
    <div className="grid items-center gap-10 pt-2 lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
      <AriaButton
        onPress={onNew}
        aria-label="New board"
        className="group sheet block aspect-[16/10] w-full rounded-[14px]! data-[hovered]:shadow-[0_0_0_1px_var(--rule-strong),0_14px_36px_-14px_rgb(10_12_20/0.3)]!"
      >
        <svg viewBox="0 0 320 200" aria-hidden="true" className="sheet-face size-full">
          <rect className="draw-on dark:stroke-[#d3d3d3]" pathLength={1} x="48" y="56" width="92" height="56" rx="6" fill="none" stroke="#1e1e1e" strokeWidth="2" />
          <path className="draw-on dark:stroke-[#d3d3d3] [animation-delay:380ms]" pathLength={1} d="M146 84c22 0 34-3 50-14" fill="none" stroke="#1e1e1e" strokeWidth="2" strokeLinecap="round" />
          <path className="draw-on dark:stroke-[#d3d3d3] [animation-delay:600ms]" pathLength={1} d="M186 64l11 5-4 11" fill="none" stroke="#1e1e1e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <rect className="fade-on [animation-delay:760ms]" x="206" y="44" width="66" height="66" rx="4" fill="#ffec99" />
          <path className="draw-on [animation-delay:900ms]" pathLength={1} d="M58 150c14-11 28 8 42-3s25 6 39-3 22 4 32 1" fill="none" stroke="#868e96" strokeWidth="2" strokeLinecap="round" />
          <circle className="fade-on [animation-delay:1300ms]" cx="176" cy="148" r="5" fill="#2b50ff" />
        </svg>
      </AriaButton>
      <div className="max-w-md">
        <h2 className="display text-[28px] leading-[34px]">Start your first board</h2>
        <p className="mt-3 text-[15px] leading-6 text-muted">
          A board is an endless sheet for sketches, diagrams and notes. It saves as you draw, keeps working offline and syncs to your other devices.
        </p>
        <div className="mt-6 flex items-center gap-3">
          <Button variant="primary" size="lg" icon="plus" onClick={onNew}>
            New board
          </Button>
          <span className="flex items-center gap-1.5 text-[14px] text-muted">
            or press <Keys combo="N" />
          </span>
        </div>
      </div>
    </div>
  );
}

function EmptyState({ query, shared }: { query: string | null; shared: boolean }) {
  const [title, body] =
    query !== null
      ? [`Nothing matches “${query}”.`, "Search looks at board names and the words written inside boards. Try a shorter word."]
      : shared
        ? ["Nothing shared with you yet.", "When someone sends you a board link and you open it, the board shows up here."]
        : ["Nothing here yet.", "Boards you make show up here."];
  return (
    <div className="max-w-md py-6">
      <p className="display text-[22px] leading-7">{title}</p>
      <p className="mt-2 text-[15px] leading-6 text-muted">{body}</p>
    </div>
  );
}
