"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { useTheme } from "@/lib/theme";
import { supabase } from "@/lib/supabase/client";
import { Button, IconButton } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Icon, type IconName } from "@/ui/icons";
import { DropMenu, type MenuEntry } from "@/ui/menu";
import { PromptDialog } from "@/ui/prompt-dialog";
import { Wordmark } from "@/ui/wordmark";
import {
  createFolder,
  duplicateScene,
  loadWorkspace,
  moveFolder,
  moveScenes,
  renameFolder,
  renameScene,
  searchScenes,
  thumbnailUrls,
  trashItems,
  type FolderItem,
  type SceneItem,
  type Workspace,
} from "./api";
import { buildTree, descendants, flatten, pathTo, type FolderNode } from "./folder-tree";

type Sort = "updated" | "name" | "created";
type Pending =
  | null
  | { kind: "new-folder" }
  | { kind: "rename-folder"; folder: FolderItem }
  | { kind: "rename-scene"; scene: SceneItem }
  | { kind: "move"; folderIds: string[]; sceneIds: string[] };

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
  const [theme, setTheme] = useTheme();

  const [ws, setWs] = useState<Workspace | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; items: SceneItem[] } | null>(null);
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem("drawlith:sort") as Sort | null) ?? "updated");
  const [layout, setLayout] = useState<"grid" | "list">(() => (localStorage.getItem("drawlith:layout") === "list" ? "list" : "grid"));
  useEffect(() => {
    localStorage.setItem("drawlith:sort", sort);
    localStorage.setItem("drawlith:layout", layout);
  }, [sort, layout]);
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
  const [toast, setToast] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const next = await loadWorkspace(userId);
    setWs(next);
    if (!next.offline) {
      const ids = [...next.scenes, ...next.shared].filter((s) => !s.localOnly).map((s) => s.id);
      setThumbs(await thumbnailUrls(ids).catch(() => ({})));
    }
  }, [userId]);

  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0);
    const onFocus = () => void refresh();
    window.addEventListener("online", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(first);
      window.removeEventListener("online", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  // Warm the offline cache with the editor's code while the dashboard is idle.
  useEffect(() => {
    const id = requestIdleCallback(() => {
      void import("@/features/editor/board-editor");
      navigator.serviceWorker?.controller?.postMessage({ type: "warm", urls: ["/board", "/trash", "/login", "/join"] });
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

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn();
      if (done) flash(done);
    } catch {
      flash(offline ? "You're offline. Try again when you're connected." : "That didn't work. Try again.");
    }
    await refresh();
  };

  const selectedIds = () => {
    const folderIds: string[] = [];
    const sceneIds: string[] = [];
    for (const key of selected) (key.startsWith("f:") ? folderIds : sceneIds).push(key.slice(2));
    return { folderIds, sceneIds };
  };

  const trashSelected = () => {
    const { folderIds, sceneIds } = selectedIds();
    if (!folderIds.length && !sceneIds.length) return;
    setSelected(new Set());
    void run(
      () => trashItems(folderIds, sceneIds),
      `Moved ${folderIds.length + sceneIds.length} item${folderIds.length + sceneIds.length === 1 ? "" : "s"} to the trash`,
    );
  };

  const newBoard = useCallback(() => {
    const id = crypto.randomUUID();
    router.push(`/board?id=${id}&new=1${folderId && view === "mine" ? `&folder=${folderId}` : ""}`);
  }, [router, folderId, view]);

  // Keyboard: "/" search, "n" new board, Delete trash, Escape clear.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, select, dialog");
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "n" && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        newBoard();
      } else if ((e.key === "Delete" || e.key === "Backspace") && !typing && selected.size) {
        e.preventDefault();
        trashSelected();
      } else if (e.key === "Escape" && !typing) {
        setSelected(new Set());
      } else if (e.key === "a" && (e.metaKey || e.ctrlKey) && !typing) {
        e.preventDefault();
        setSelected(new Set([...visibleFolders.map((f) => `f:${f.id}`), ...visibleScenes.map((s) => `s:${s.id}`)]));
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
    if (blocked) return flash("A folder can't go inside itself.");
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
  const signOut = async () => {
    await supabase().auth.signOut();
    router.replace("/login");
  };
  const sceneMenu = (s: SceneItem) =>
    s.role === "owner" ? (
      <ItemMenu
        label={`Actions for ${s.name}`}
        disabled={offline}
        items={[
          { id: "rename", label: "Rename…" },
          { id: "duplicate", label: "Duplicate", icon: "duplicate" },
          { id: "move", label: "Move to…", icon: "folder" },
          "separator",
          { id: "trash", label: "Move to trash", icon: "trash", danger: true },
        ]}
        onAction={(k) => {
          if (k === "rename") setPending({ kind: "rename-scene", scene: s });
          if (k === "duplicate") void run(() => duplicateScene(s.id), "Duplicated");
          if (k === "move") setPending({ kind: "move", folderIds: [], sceneIds: [s.id] });
          if (k === "trash") void run(() => trashItems([], [s.id]), "Moved to the trash");
        }}
      />
    ) : undefined;
  const sceneMeta = (s: SceneItem) => (s.localOnly ? "On this device only" : `Edited ${ago(s.updatedAt)}`);
  const folderMenu = (f: FolderItem) => (
    <ItemMenu
      label={`Actions for ${f.name}`}
      disabled={offline}
      items={[
        { id: "rename", label: "Rename…" },
        { id: "move", label: "Move to…", icon: "folder" },
        "separator",
        { id: "trash", label: "Move to trash", icon: "trash", danger: true },
      ]}
      onAction={(k) => {
        if (k === "rename") setPending({ kind: "rename-folder", folder: f });
        if (k === "move") setPending({ kind: "move", folderIds: [f.id], sceneIds: [] });
        if (k === "trash") void run(() => trashItems([f.id], []), "Moved to the trash");
      }}
    />
  );

  return (
    <div className="flex min-h-dvh">
      {/* Sidebar: where things are. */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-rule md:flex">
        <div className="flex h-14 shrink-0 items-center px-4">
          <Link href="/" aria-label="Drawlith: all boards" className="rounded-[3px]">
            <Wordmark />
          </Link>
        </div>
        <div className="px-3 pb-4">
          <Button variant="primary" className="w-full justify-between" onClick={newBoard}>
            <span className="flex items-center gap-1.5">
              <Icon name="plus" size={18} />
              New board
            </span>
            <kbd className="text-[11px] text-bed/60">N</kbd>
          </Button>
        </div>
        <nav aria-label="Boards and folders" className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          <NavItem href="/" icon="boards" active={view === "mine" && !folderId && !results} count={boardsIn(null)} onDrop={(e) => onDropToFolder(null, e)}>
            All boards
          </NavItem>
          <div className="mt-5 mb-1 flex h-6 items-center justify-between pr-0.5 pl-2.5">
            <h2 className="text-[12px] font-medium text-muted">Folders</h2>
            <IconButton icon="plus" label="New folder" size={24} tooltip="right" isDisabled={offline} onPress={() => setPending({ kind: "new-folder" })} />
          </div>
          {tree.length ? (
            <FolderList nodes={tree} activeId={view === "mine" && !results ? folderId : null} count={boardsIn} onDrop={onDropToFolder} />
          ) : (
            <p className="px-2.5 text-[12px] text-muted">No folders yet.</p>
          )}
          <div className="mt-5 space-y-px">
            {(ws?.shared.length ?? 0) > 0 && (
              <NavItem href="/?view=shared" icon="user" active={view === "shared" && !results} count={ws?.shared.length}>
                Shared with you
              </NavItem>
            )}
            <NavItem href="/trash" icon="trash" active={false}>
              Trash
            </NavItem>
          </div>
        </nav>
        <div className="flex items-center gap-0.5 border-t border-rule py-2 pr-2 pl-3.5">
          <p className="min-w-0 flex-1 truncate text-[12px] text-muted" title={email}>
            {email}
          </p>
          <IconButton
            icon={theme === "dark" ? "sun" : "moon"}
            label={theme === "dark" ? "Light theme" : "Dark theme"}
            tooltip="top"
            onPress={() => setTheme(theme === "dark" ? "light" : "dark")}
          />
          <IconButton icon="signout" label="Sign out" tooltip="top" onPress={() => void signOut()} />
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        {/* Narrow screens: the sidebar folds into this bar. */}
        <div className="flex h-12 items-center gap-1 border-b border-rule px-3 md:hidden">
          <Link href="/" aria-label="Drawlith: all boards" className="mr-auto">
            <Wordmark />
          </Link>
          <IconButton icon="plus" label="New board" onPress={newBoard} />
          <DropMenu
            label="Menu"
            trigger={
              <AriaButton
                aria-label="Menu"
                className="grid size-8 place-items-center rounded-[4px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-ink data-[pressed]:bg-bed-2"
              >
                <Icon name="more" />
              </AriaButton>
            }
            items={[
              { id: "home", label: "All boards", icon: "boards" },
              ...((ws?.shared.length ?? 0) > 0 ? [{ id: "shared", label: "Shared with you", icon: "user" } as const] : []),
              { id: "trash", label: "Trash", icon: "trash" },
              { id: "folder", label: "New folder", icon: "folder", disabled: offline },
              "separator",
              { id: "theme", label: theme === "dark" ? "Light theme" : "Dark theme", icon: theme === "dark" ? "sun" : "moon" },
              { id: "signout", label: "Sign out", icon: "signout" },
            ]}
            onAction={(id) => {
              if (id === "home") router.push("/");
              if (id === "shared") router.push("/?view=shared");
              if (id === "trash") router.push("/trash");
              if (id === "folder") setPending({ kind: "new-folder" });
              if (id === "theme") setTheme(theme === "dark" ? "light" : "dark");
              if (id === "signout") void signOut();
            }}
          />
        </div>

        <header className="flex flex-wrap items-end gap-x-6 gap-y-4 px-5 pt-6 md:px-10 md:pt-10">
          <div className="min-w-0 flex-1">
            <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em] [overflow-wrap:anywhere]">
              {!results && view === "mine" && crumbs.length > 0 && (
                <span className="text-muted">
                  <Link href="/" className="hover:text-ink">
                    All boards
                  </Link>
                  {crumbs.slice(0, -1).map((c) => (
                    <span key={c.id}>
                      <span className="px-1.5 text-rule">/</span>
                      <Link href={`/?folder=${c.id}`} className="hover:text-ink">
                        {c.name}
                      </Link>
                    </span>
                  ))}
                  <span className="px-1.5 text-rule">/</span>
                </span>
              )}
              {results && <span className="text-muted">Search for </span>}
              {title}
            </h1>
            <p className="mt-1 h-5 text-[13px] text-muted">{ws ? summary : ""}</p>
          </div>
          <div className="flex w-full items-center gap-1.5 md:w-auto">
            <form role="search" className="relative flex-1 md:w-72 md:flex-none" onSubmit={(e) => e.preventDefault()}>
              <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
              <input
                ref={searchRef}
                type="search"
                placeholder="Search names and text in boards"
                aria-label="Search boards"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-8 w-full rounded-[4px] border border-rule bg-plate pr-8 pl-9 text-[13px] placeholder:text-muted focus:border-ink focus:outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                  className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded-[3px] text-muted hover:text-ink"
                >
                  <Icon name="close" size={14} />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[11px] text-muted">/</kbd>
              )}
            </form>
            {!results && (
              <DropMenu
                label="Sort boards"
                trigger={
                  <AriaButton className="flex h-8 shrink-0 items-center gap-1 rounded-[4px] px-2 text-[13px] font-medium outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-ink data-[hovered]:bg-bed-2">
                    {SORTS.find(([s]) => s === sort)?.[1]}
                    <Icon name="down" size={16} className="text-muted" />
                  </AriaButton>
                }
                items={SORTS.map(([id, label]) => ({ id, label, checked: id === sort }))}
                onAction={(id) => setSort(id as Sort)}
              />
            )}
            <div role="group" aria-label="Layout" className="flex shrink-0 rounded-[4px] bg-bed-2 p-0.5">
              {(["grid", "list"] as const).map((l) => (
                <AriaButton
                  key={l}
                  aria-label={l === "grid" ? "Show as previews" : "Show as list"}
                  aria-pressed={layout === l}
                  onPress={() => setLayout(l)}
                  className={`grid h-7 w-8 place-items-center rounded-[3px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-ink ${
                    layout === l ? "bg-plate text-ink shadow-[0_0_0_1px_var(--rule)]" : "text-muted data-[hovered]:text-ink"
                  }`}
                >
                  <Icon name={l === "grid" ? "boards" : "list"} size={18} />
                </AriaButton>
              ))}
            </div>
          </div>
        </header>

        {offline && (
          <p role="status" className="mx-5 mt-5 flex items-center gap-2.5 rounded-[4px] bg-bed-2 px-3 py-2 text-[13px] md:mx-10">
            <Icon name="cloudOff" size={18} className="shrink-0 text-muted" />
            You're offline. Boards you've opened on this device still work, and new boards sync later. Folders need a connection.
          </p>
        )}

        <div className="flex-1 px-5 pt-7 pb-16 md:px-10">
          {ws === null ? (
            <Skeleton />
          ) : visibleFolders.length === 0 && visibleScenes.length === 0 ? (
            <EmptyState query={results ? query.trim() : null} shared={view === "shared"} inFolder={!!folderId} onNew={newBoard} />
          ) : (
            <div className="space-y-8">
              {visibleFolders.length > 0 && (
                <section aria-label="Folders">
                  <ul className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-2">
                    {visibleFolders.map((f) => (
                      <li key={f.id}>
                        <FolderTile
                          folder={f}
                          count={boardsIn(f.id)}
                          selected={selected.has(`f:${f.id}`)}
                          onToggle={() => toggle(`f:${f.id}`)}
                          onDragStart={(e) => dragPayload(`f:${f.id}`, e)}
                          onDrop={(e) => onDropToFolder(f.id, e)}
                          menu={folderMenu(f)}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {visibleScenes.length > 0 && (
                <section aria-label="Boards">
                  {layout === "grid" ? (
                    <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-6 gap-y-8">
                      {visibleScenes.map((s) => (
                        <li key={s.id}>
                          <Print
                            scene={s}
                            meta={sceneMeta(s)}
                            thumb={thumbs[s.id]}
                            selected={selected.has(`s:${s.id}`)}
                            onToggle={() => toggle(`s:${s.id}`)}
                            onDragStart={s.role === "owner" ? (e) => dragPayload(`s:${s.id}`, e) : undefined}
                            menu={sceneMenu(s)}
                          />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <BoardTable
                      scenes={visibleScenes}
                      thumbs={thumbs}
                      selected={selected}
                      toggle={toggle}
                      dragPayload={dragPayload}
                      menu={sceneMenu}
                    />
                  )}
                </section>
              )}
            </div>
          )}
        </div>

        {/* Bulk actions dock to the bottom of the work area. */}
        {selected.size > 0 && (
          <div role="toolbar" aria-label="Selected items" className="sheet-in sticky bottom-0 z-20 flex items-center gap-1 bg-ink px-5 py-2 text-[13px] text-bed md:px-10">
            <span className="mr-3 font-semibold">{selected.size} selected</span>
            <button
              type="button"
              className="h-8 rounded-[4px] px-3 font-medium hover:bg-bed/10 disabled:opacity-40"
              disabled={offline}
              onClick={() => setPending({ kind: "move", ...selectedIds() })}
            >
              Move to…
            </button>
            <button type="button" className="h-8 rounded-[4px] px-3 font-medium hover:bg-bed/10 disabled:opacity-40" disabled={offline} onClick={trashSelected}>
              Move to trash
            </button>
            <button type="button" className="ml-auto h-8 rounded-[4px] px-3 font-medium text-bed/70 hover:bg-bed/10 hover:text-bed" onClick={() => setSelected(new Set())}>
              Clear selection
            </button>
          </div>
        )}
      </main>

      {toast && (
        <div role="status" className="pop-in fixed bottom-5 left-5 z-50 rounded-[4px] bg-ink px-3.5 py-2 text-[13px] text-bed shadow-pop md:left-[16.25rem]">
          {toast}
        </div>
      )}

      {pending?.kind === "new-folder" && (
        <PromptDialog
          title="New folder"
          label="Folder name"
          submitLabel="Create folder"
          onClose={() => setPending(null)}
          onSubmit={async (name) => {
            await createFolder(name, view === "mine" ? folderId : null);
            await refresh();
          }}
        />
      )}
      {pending?.kind === "rename-folder" && (
        <PromptDialog
          title="Rename folder"
          label="Folder name"
          initial={pending.folder.name}
          submitLabel="Rename"
          onClose={() => setPending(null)}
          onSubmit={async (name) => {
            await renameFolder(pending.folder.id, name);
            await refresh();
          }}
        />
      )}
      {pending?.kind === "rename-scene" && (
        <PromptDialog
          title="Rename board"
          label="Board name"
          initial={pending.scene.name}
          submitLabel="Rename"
          onClose={() => setPending(null)}
          onSubmit={async (name) => {
            await renameScene(pending.scene.id, name);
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

/** Drag-and-drop target behaviour shared by sidebar items and folder tiles. */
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

function NavItem({
  href,
  icon,
  active,
  count,
  children,
  onDrop,
  depth = 0,
}: {
  href: string;
  icon?: IconName;
  active: boolean;
  count?: number;
  children: ReactNode;
  onDrop?(e: React.DragEvent): void;
  depth?: number;
}) {
  const drop = useDropTarget(onDrop);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      {...drop.props}
      style={{ paddingLeft: 10 + depth * 14 }}
      className={`flex h-8 items-center gap-2 rounded-[4px] pr-2 text-[14px] ${drop.over ? "bg-highlight text-on-highlight" : active ? "font-semibold" : "hover:bg-bed-2"}`}
    >
      {icon && <Icon name={icon} size={18} className={active ? "" : "text-muted"} />}
      <span className="min-w-0 flex-1 truncate">{active ? <span className="mark px-0.5">{children}</span> : children}</span>
      {count !== undefined && count > 0 && <span className="text-[12px] font-normal text-muted">{count}</span>}
    </Link>
  );
}

function FolderList({
  nodes,
  activeId,
  count,
  onDrop,
}: {
  nodes: FolderNode[];
  activeId: string | null;
  count(id: string): number;
  onDrop(target: string, e: React.DragEvent): void;
}) {
  return (
    <ul className="space-y-px">
      {nodes.map((n) => (
        <li key={n.id}>
          <NavItem href={`/?folder=${n.id}`} icon="folder" active={activeId === n.id} depth={n.depth} count={count(n.id)} onDrop={(e) => onDrop(n.id, e)}>
            {n.name}
          </NavItem>
          {n.children.length > 0 && <FolderList nodes={n.children} activeId={activeId} count={count} onDrop={onDrop} />}
        </li>
      ))}
    </ul>
  );
}

/** Ctrl/⌘/Shift-click selects instead of opening. */
const selectClick = (onToggle: () => void) => (e: React.MouseEvent) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) {
    e.preventDefault();
    onToggle();
  }
};

function FolderTile({
  folder,
  count,
  selected,
  onToggle,
  onDragStart,
  onDrop,
  menu,
}: {
  folder: FolderItem;
  count: number;
  selected: boolean;
  onToggle(): void;
  onDragStart(e: React.DragEvent): void;
  onDrop(e: React.DragEvent): void;
  menu: ReactNode;
}) {
  const drop = useDropTarget(onDrop);
  return (
    <div className="group relative" draggable onDragStart={onDragStart} {...drop.props}>
      <Link
        href={`/?folder=${folder.id}`}
        onClick={selectClick(onToggle)}
        className={`flex h-12 items-center gap-3 border pr-11 pl-10 ${
          drop.over ? "border-ink bg-highlight/40" : selected ? "border-ink bg-plate" : "border-rule bg-plate hover:border-ink"
        }`}
      >
        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{selected ? <span className="mark">{folder.name}</span> : folder.name}</span>
        <span className="text-[12px] text-muted">{count}</span>
      </Link>
      <label className="absolute top-1/2 left-3 grid size-5 -translate-y-1/2 place-items-center">
        <span className="sr-only">Select {folder.name}</span>
        <Icon name="folder" size={18} className={`text-muted ${selected ? "hidden" : "group-focus-within:hidden group-hover:hidden"}`} />
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          className={`size-4 accent-[var(--ink)] ${selected ? "" : "sr-only group-focus-within:not-sr-only group-hover:not-sr-only"}`}
        />
      </label>
      <div className="absolute top-1/2 right-1.5 -translate-y-1/2">{menu}</div>
    </div>
  );
}

/** A board as a print: its preview on the plate, the name set below. */
function Print({
  scene,
  meta,
  thumb,
  selected,
  onToggle,
  onDragStart,
  menu,
}: {
  scene: SceneItem;
  meta: string;
  thumb?: string;
  selected: boolean;
  onToggle(): void;
  onDragStart?(e: React.DragEvent): void;
  menu?: ReactNode;
}) {
  return (
    <div className="group relative" draggable={!!onDragStart} onDragStart={onDragStart}>
      <Link href={`/board?id=${scene.id}`} onClick={selectClick(onToggle)} className="block rounded-[2px] focus-visible:outline-offset-4">
        <div
          className={`relative grid aspect-[4/3] place-items-center overflow-hidden border bg-plate transition-colors ${
            selected ? "border-ink ring-1 ring-ink" : "border-rule group-hover:border-ink"
          }`}
        >
          {thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb} alt="" loading="lazy" className="size-full object-contain p-3 dark:invert dark:hue-rotate-180" />
          ) : (
            <span className="text-[12px] text-muted">{scene.localOnly ? "Preview after it syncs" : "No preview yet"}</span>
          )}
        </div>
        <p className="mt-2.5 truncate text-[14px] leading-5 font-semibold">{selected ? <span className="mark">{scene.name}</span> : scene.name}</p>
        <p className="truncate text-[12px] leading-4 text-muted">{meta}</p>
      </Link>
      <label
        className={`absolute top-2 left-2 grid size-6 place-items-center rounded-[3px] bg-plate shadow-[0_0_0_1px_var(--rule)] ${
          selected ? "" : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        }`}
      >
        <span className="sr-only">Select {scene.name}</span>
        <input type="checkbox" checked={selected} onChange={onToggle} className="size-4 accent-[var(--ink)]" />
      </label>
      {menu && <div className="absolute top-1.5 right-1.5">{menu}</div>}
    </div>
  );
}

function BoardTable({
  scenes,
  thumbs,
  selected,
  toggle,
  dragPayload,
  menu,
}: {
  scenes: SceneItem[];
  thumbs: Record<string, string>;
  selected: Set<string>;
  toggle(key: string): void;
  dragPayload(key: string, e: React.DragEvent): void;
  menu(s: SceneItem): ReactNode;
}) {
  return (
    <table className="w-full table-fixed text-left">
      <thead>
        <tr className="border-b border-rule text-[12px] text-muted">
          <th scope="col" className="w-9 pb-2 font-medium">
            <span className="sr-only">Selected</span>
          </th>
          <th scope="col" className="pb-2 font-medium">
            Name
          </th>
          <th scope="col" className="hidden w-40 pb-2 font-medium sm:table-cell">
            Edited
          </th>
          <th scope="col" className="hidden w-36 pb-2 font-medium lg:table-cell">
            Created
          </th>
          <th scope="col" className="w-10 pb-2">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {scenes.map((s) => {
          const on = selected.has(`s:${s.id}`);
          return (
            <tr
              key={s.id}
              draggable={s.role === "owner"}
              onDragStart={s.role === "owner" ? (e) => dragPayload(`s:${s.id}`, e) : undefined}
              className={`group border-b border-rule/70 ${on ? "bg-highlight/15" : "hover:bg-bed-2/60"}`}
            >
              <td className="py-2">
                <input type="checkbox" checked={on} onChange={() => toggle(`s:${s.id}`)} aria-label={`Select ${s.name}`} className="size-4 accent-[var(--ink)]" />
              </td>
              <td className="py-2">
                <Link href={`/board?id=${s.id}`} className="flex min-w-0 items-center gap-3 rounded-[3px]">
                  <span className="grid h-9 w-12 shrink-0 place-items-center overflow-hidden border border-rule bg-plate">
                    {thumbs[s.id] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbs[s.id]} alt="" loading="lazy" className="size-full object-contain p-0.5 dark:invert dark:hue-rotate-180" />
                    )}
                  </span>
                  <span className="truncate text-[14px] font-semibold">{on ? <span className="mark">{s.name}</span> : s.name}</span>
                  {s.localOnly && <span className="shrink-0 text-[12px] text-muted">On this device only</span>}
                </Link>
              </td>
              <td className="hidden py-2 text-[13px] text-muted sm:table-cell">{ago(s.updatedAt)}</td>
              <td className="hidden py-2 text-[13px] text-muted lg:table-cell">{dateFmt.format(new Date(s.createdAt))}</td>
              <td className="relative py-2">{menu(s)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function ItemMenu({
  label,
  items,
  onAction,
  disabled,
}: {
  label: string;
  items: MenuEntry[];
  onAction(key: string): void;
  disabled?: boolean;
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
          className="grid size-7 place-items-center rounded-[3px] bg-plate text-muted opacity-0 shadow-[0_0_0_1px_var(--rule)] outline-none group-focus-within:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100 data-[disabled]:hidden data-[focus-visible]:outline-2 data-[focus-visible]:outline-ink data-[hovered]:text-ink [@media(hover:none)]:opacity-100"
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
  const row = "flex h-9 w-full items-center gap-2 truncate rounded-[4px] pr-3 text-left text-[14px] hover:bg-bed-2";
  return (
    <Dialog title="Move to" description="Choose where these should live." onClose={onClose}>
      <ul className="-mx-2 max-h-[50vh] overflow-auto">
        <li>
          <button type="button" className={row} style={{ paddingLeft: 8 }} onClick={() => onMove(null)}>
            <Icon name="boards" size={18} className="text-muted" />
            All boards
          </button>
        </li>
        {options.map((f) => (
          <li key={f.id}>
            <button type="button" className={row} style={{ paddingLeft: 8 + (f.depth + 1) * 16 }} onClick={() => onMove(f.id)}>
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
    <ul aria-busy="true" aria-label="Loading boards" className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-6 gap-y-8">
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} className="animate-pulse">
          <div className="aspect-[4/3] border border-rule bg-plate/60" />
          <div className="mt-3 h-3 w-2/3 rounded-[2px] bg-bed-2" />
          <div className="mt-2 h-2.5 w-1/3 rounded-[2px] bg-bed-2" />
        </li>
      ))}
    </ul>
  );
}

function EmptyState({ query, shared, inFolder, onNew }: { query: string | null; shared: boolean; inFolder: boolean; onNew(): void }) {
  if (query !== null)
    return (
      <div className="max-w-md">
        <p className="text-[17px] font-semibold">Nothing matches “{query}”.</p>
        <p className="mt-1 text-muted">Search looks at board names and the words written inside boards. Try a shorter word.</p>
      </div>
    );
  if (shared)
    return (
      <div className="max-w-md">
        <p className="text-[17px] font-semibold">Nothing shared with you yet.</p>
        <p className="mt-1 text-muted">When someone sends you a board link and you open it, the board shows up here.</p>
      </div>
    );
  return (
    <div className="flex max-w-xl flex-col items-start gap-6 sm:flex-row sm:items-center">
      {/* A blank plate inside crop marks. */}
      <svg width="132" height="100" viewBox="0 0 132 100" aria-hidden="true" className="shrink-0">
        <rect x="14" y="12" width="104" height="76" fill="var(--plate)" stroke="var(--rule)" />
        <path d="M2 12h8M14 0v8M122 12h8M118 0v8M2 88h8M14 92v8M122 88h8M118 92v8" stroke="var(--ink)" strokeWidth="1.4" />
        <path d="M38 58l52-17 3 13-52 17z" fill="var(--highlight)" />
      </svg>
      <div>
        <p className="text-[17px] font-semibold">{inFolder ? "This folder is empty." : "Your first board starts here."}</p>
        <p className="mt-1 text-muted">
          {inFolder ? "Start a board in it, or drag boards onto it in the sidebar." : "Boards save as you draw, work offline, and sync to your other devices."}
        </p>
        <div className="mt-4 flex items-center gap-3">
          <Button variant="primary" icon="plus" onClick={onNew}>
            New board
          </Button>
          <span className="text-[13px] text-muted">
            or press <kbd className="font-semibold text-ink">N</kbd>
          </span>
        </div>
      </div>
    </div>
  );
}
