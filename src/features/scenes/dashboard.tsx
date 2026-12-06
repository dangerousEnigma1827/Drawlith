"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button as AriaButton, Menu, MenuItem, MenuTrigger, Popover } from "react-aria-components";
import { useTheme } from "@/lib/theme";
import { supabase } from "@/lib/supabase/client";
import { Button, Field } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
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

const EMPTY: Set<string> = new Set();
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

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
  const [sort, setSort] = useState<Sort>("updated");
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

  const title = results ? `Results for “${query.trim()}”` : view === "shared" ? "Shared with you" : (crumbs.at(-1)?.name ?? "All boards");

  return (
    <div className="flex min-h-dvh">
      {/* Sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-rule px-3 py-4 md:flex">
        <Link href="/" className="mb-6 px-2">
          <Wordmark />
        </Link>
        <nav aria-label="Folders" className="flex-1 space-y-0.5 overflow-auto text-sm">
          <SidebarLink
            href="/"
            active={view === "mine" && !folderId && !results}
            onDrop={(e) => onDropToFolder(null, e)}
          >
            All boards
          </SidebarLink>
          <FolderList nodes={tree} activeId={view === "mine" ? folderId : null} onDrop={onDropToFolder} />
          {(ws?.shared.length ?? 0) > 0 && (
            <SidebarLink href="/?view=shared" active={view === "shared" && !results}>
              Shared with you
            </SidebarLink>
          )}
          <SidebarLink href="/trash" active={false}>
            Trash
          </SidebarLink>
        </nav>
        <div className="mt-4 space-y-1 border-t border-rule pt-3 text-sm">
          <button
            type="button"
            className="w-full rounded-md px-2 py-1.5 text-left hover:bg-rule/60"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? "Light mode" : "Dark mode"}
          </button>
          <button
            type="button"
            className="w-full rounded-md px-2 py-1.5 text-left hover:bg-rule/60"
            onClick={async () => {
              await supabase().auth.signOut();
              router.replace("/login");
            }}
          >
            Sign out
            <span className="block truncate text-xs text-pencil">{email}</span>
          </button>
        </div>
      </aside>

      {/* Main */}
      <main className="min-w-0 flex-1 px-5 py-4 md:px-10 md:py-8">
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <div className="md:hidden">
            <Wordmark />
          </div>
          <form role="search" className="relative min-w-48 flex-1 md:max-w-md" onSubmit={(e) => e.preventDefault()}>
            <Field
              ref={searchRef}
              type="search"
              placeholder="Search boards and the text inside them"
              aria-label="Search boards"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pr-9"
            />
            <kbd className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-pencil">/</kbd>
          </form>
          <div className="ml-auto flex items-center gap-2">
            {view === "mine" && !results && (
              <Button onClick={() => setPending({ kind: "new-folder" })} disabled={offline}>
                New folder
              </Button>
            )}
            <Button variant="primary" onClick={newBoard}>
              New board
            </Button>
          </div>
        </div>

        {offline && (
          <p role="status" className="mb-6 rounded-lg border border-rule bg-paper px-4 py-3 text-sm">
            You're offline. You can open boards you've used on this device and create new ones; organising folders needs a connection.
          </p>
        )}

        <div className="mb-5 flex flex-wrap items-end gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1">
            {crumbs.length > 1 && !results && view === "mine" && (
              <nav aria-label="Breadcrumb" className="mb-1 flex flex-wrap gap-1 text-sm text-pencil">
                <Link href="/" className="hover:text-graphite">
                  All boards
                </Link>
                {crumbs.slice(0, -1).map((c) => (
                  <span key={c.id} className="flex gap-1">
                    <span aria-hidden="true">/</span>
                    <Link href={`/?folder=${c.id}`} className="hover:text-graphite">
                      {c.name}
                    </Link>
                  </span>
                ))}
              </nav>
            )}
            <h1 className="truncate text-3xl font-semibold tracking-tight">{title}</h1>
          </div>
          {!results && (
            <label className="flex items-center gap-2 text-sm text-pencil">
              Sort by
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
                className="rounded-md border border-rule bg-paper px-2 py-1 text-graphite"
              >
                <option value="updated">Last edited</option>
                <option value="name">Name</option>
                <option value="created">Date created</option>
              </select>
            </label>
          )}
        </div>

        {ws === null ? (
          <p className="text-pencil">Loading your boards…</p>
        ) : visibleFolders.length === 0 && visibleScenes.length === 0 ? (
          <EmptyState results={!!results} shared={view === "shared"} inFolder={!!folderId} onNew={newBoard} />
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-x-5 gap-y-7">
            {visibleFolders.map((f) => (
              <li key={f.id}>
                <Tile
                  href={`/?folder=${f.id}`}
                  name={f.name}
                  meta={`${ws.scenes.filter((s) => s.folderId === f.id).length} boards`}
                  selected={selected.has(`f:${f.id}`)}
                  onToggle={() => toggle(`f:${f.id}`)}
                  onDragStart={(e) => dragPayload(`f:${f.id}`, e)}
                  onDrop={(e) => onDropToFolder(f.id, e)}
                  folder
                  menu={
                    <ItemMenu
                      label={`Actions for ${f.name}`}
                      disabled={offline}
                      items={[
                        ["rename", "Rename"],
                        ["move", "Move to…"],
                        ["trash", "Move to trash"],
                      ]}
                      onAction={(k) => {
                        if (k === "rename") setPending({ kind: "rename-folder", folder: f });
                        if (k === "move") setPending({ kind: "move", folderIds: [f.id], sceneIds: [] });
                        if (k === "trash") void run(() => trashItems([f.id], []), "Moved to the trash");
                      }}
                    />
                  }
                />
              </li>
            ))}
            {visibleScenes.map((s) => (
              <li key={s.id}>
                <Tile
                  href={`/board?id=${s.id}`}
                  name={s.name}
                  meta={s.localOnly ? "On this device only, syncs when online" : `Edited ${ago(s.updatedAt)}`}
                  thumb={thumbs[s.id]}
                  selected={selected.has(`s:${s.id}`)}
                  onToggle={() => toggle(`s:${s.id}`)}
                  onDragStart={s.role === "owner" ? (e) => dragPayload(`s:${s.id}`, e) : undefined}
                  menu={
                    s.role === "owner" ? (
                      <ItemMenu
                        label={`Actions for ${s.name}`}
                        disabled={offline}
                        items={[
                          ["rename", "Rename"],
                          ["duplicate", "Duplicate"],
                          ["move", "Move to…"],
                          ["trash", "Move to trash"],
                        ]}
                        onAction={(k) => {
                          if (k === "rename") setPending({ kind: "rename-scene", scene: s });
                          if (k === "duplicate") void run(() => duplicateScene(s.id), "Duplicated");
                          if (k === "move") setPending({ kind: "move", folderIds: [], sceneIds: [s.id] });
                          if (k === "trash") void run(() => trashItems([], [s.id]), "Moved to the trash");
                        }}
                      />
                    ) : undefined
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </main>

      {/* Bulk actions */}
      {selected.size > 0 && (
        <div
          role="toolbar"
          aria-label="Selected items"
          className="fixed inset-x-0 bottom-6 z-40 mx-auto flex w-fit items-center gap-1 rounded-xl bg-graphite p-1.5 pl-4 text-sm text-stone shadow-xl"
        >
          <span className="mr-2">{selected.size} selected</span>
          <button type="button" className="rounded-lg px-3 py-1.5 hover:bg-white/10" disabled={offline}
            onClick={() => setPending({ kind: "move", ...selectedIds() })}>
            Move to…
          </button>
          <button type="button" className="rounded-lg px-3 py-1.5 hover:bg-white/10" disabled={offline} onClick={trashSelected}>
            Move to trash
          </button>
          <button type="button" className="rounded-lg px-3 py-1.5 hover:bg-white/10" onClick={() => setSelected(new Set())}>
            Clear
          </button>
        </div>
      )}

      {toast && (
        <div role="status" className="fixed right-6 bottom-6 z-50 rounded-lg bg-graphite px-4 py-2.5 text-sm text-stone shadow-lg">
          {toast}
        </div>
      )}

      {pending?.kind === "new-folder" && (
        <PromptDialog title="New folder" label="Folder name" submitLabel="Create folder" onClose={() => setPending(null)}
          onSubmit={async (name) => {
            await createFolder(name, view === "mine" ? folderId : null);
            await refresh();
          }} />
      )}
      {pending?.kind === "rename-folder" && (
        <PromptDialog title="Rename folder" label="Folder name" initial={pending.folder.name} submitLabel="Rename"
          onClose={() => setPending(null)}
          onSubmit={async (name) => {
            await renameFolder(pending.folder.id, name);
            await refresh();
          }} />
      )}
      {pending?.kind === "rename-scene" && (
        <PromptDialog title="Rename board" label="Board name" initial={pending.scene.name} submitLabel="Rename"
          onClose={() => setPending(null)}
          onSubmit={async (name) => {
            await renameScene(pending.scene.id, name);
            await refresh();
          }} />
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

function SidebarLink({
  href,
  active,
  children,
  onDrop,
  depth = 0,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
  onDrop?(e: React.DragEvent): void;
  depth?: number;
}) {
  const [over, setOver] = useState(false);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      onDragOver={onDrop ? (e) => (e.preventDefault(), setOver(true)) : undefined}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop ? (e) => (setOver(false), onDrop(e)) : undefined}
      style={{ paddingLeft: 8 + depth * 14 }}
      className={`block truncate rounded-md py-1.5 pr-2 ${active ? "font-semibold" : "hover:bg-rule/60"} ${over ? "bg-highlight text-on-highlight" : ""}`}
    >
      {active ? <span className="mark px-1">{children}</span> : children}
    </Link>
  );
}

function FolderList({
  nodes,
  activeId,
  onDrop,
}: {
  nodes: FolderNode[];
  activeId: string | null;
  onDrop(target: string, e: React.DragEvent): void;
}) {
  return (
    <>
      {nodes.map((n) => (
        <div key={n.id}>
          <SidebarLink href={`/?folder=${n.id}`} active={activeId === n.id} depth={n.depth + 1} onDrop={(e) => onDrop(n.id, e)}>
            {n.name}
          </SidebarLink>
          {n.children.length > 0 && <FolderList nodes={n.children} activeId={activeId} onDrop={onDrop} />}
        </div>
      ))}
    </>
  );
}

function Tile({
  href,
  name,
  meta,
  thumb,
  folder,
  selected,
  onToggle,
  onDragStart,
  onDrop,
  menu,
}: {
  href: string;
  name: string;
  meta: string;
  thumb?: string;
  folder?: boolean;
  selected: boolean;
  onToggle(): void;
  onDragStart?(e: React.DragEvent): void;
  onDrop?(e: React.DragEvent): void;
  menu?: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      className="group relative"
      draggable={!!onDragStart}
      onDragStart={onDragStart}
      onDragOver={onDrop ? (e) => (e.preventDefault(), setOver(true)) : undefined}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop ? (e) => (setOver(false), onDrop(e)) : undefined}
    >
      <Link
        href={href}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey) {
            e.preventDefault();
            onToggle();
          }
        }}
        className="block rounded-lg focus-visible:outline-offset-4"
      >
        <div
          className={`relative aspect-[4/3] overflow-hidden rounded-lg border transition-colors ${
            selected ? "border-graphite ring-2 ring-highlight" : over ? "border-graphite" : "border-rule group-hover:border-pencil"
          } ${folder ? "bg-stone" : "bg-white dark:bg-[#121212]"}`}
        >
          {folder ? (
            <FolderGlyph />
          ) : thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb} alt="" loading="lazy" className="h-full w-full object-contain p-2 dark:invert dark:hue-rotate-180" />
          ) : (
            <span className="grid h-full place-items-center text-sm text-pencil">No preview yet</span>
          )}
        </div>
        <div className="mt-2.5 pr-8">
          <p className={`truncate font-medium ${selected ? "" : ""}`}>{selected ? <span className="mark px-1">{name}</span> : name}</p>
          <p className="truncate text-sm text-pencil">{meta}</p>
        </div>
      </Link>
      <label className={`absolute top-2 left-2 ${selected ? "opacity-100" : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"}`}>
        <span className="sr-only">Select {name}</span>
        <input type="checkbox" checked={selected} onChange={onToggle} className="size-4 accent-[var(--graphite)]" />
      </label>
      {menu && <div className="absolute right-0 bottom-3">{menu}</div>}
    </div>
  );
}

function FolderGlyph() {
  return (
    <svg viewBox="0 0 120 90" className="h-full w-full p-8" aria-hidden="true">
      <path d="M10 22c0-4 3-7 7-7h26l8 8h52c4 0 7 3 7 7v43c0 4-3 7-7 7H17c-4 0-7-3-7-7z" fill="var(--paper)" stroke="var(--pencil)" strokeWidth="2" />
      <path d="M22 50c12-6 28-9 52-10" stroke="var(--highlight)" strokeWidth="5" strokeLinecap="round" fill="none" />
    </svg>
  );
}

function ItemMenu({
  label,
  items,
  onAction,
  disabled,
}: {
  label: string;
  items: [string, string][];
  onAction(key: string): void;
  disabled?: boolean;
}) {
  return (
    <MenuTrigger>
      <AriaButton
        aria-label={label}
        isDisabled={disabled}
        className="grid size-8 place-items-center rounded-md text-pencil outline-none hover:bg-rule/60 hover:text-graphite focus-visible:ring-2 focus-visible:ring-graphite disabled:opacity-40"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="3" cy="8" r="1.5" fill="currentColor" />
          <circle cx="8" cy="8" r="1.5" fill="currentColor" />
          <circle cx="13" cy="8" r="1.5" fill="currentColor" />
        </svg>
      </AriaButton>
      <Popover className="min-w-44 rounded-lg border border-rule bg-paper p-1 text-sm text-graphite shadow-xl outline-none">
        <Menu onAction={(k) => onAction(String(k))} className="outline-none">
          {items.map(([id, text]) => (
            <MenuItem
              key={id}
              id={id}
              className={`cursor-default rounded-md px-3 py-1.5 outline-none data-[focused]:bg-rule/70 ${id === "trash" ? "text-danger" : ""}`}
            >
              {text}
            </MenuItem>
          ))}
        </Menu>
      </Popover>
    </MenuTrigger>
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
  return (
    <Dialog title="Move to" onClose={onClose}>
      <ul className="max-h-[50vh] space-y-0.5 overflow-auto text-sm">
        <li>
          <button type="button" className="w-full rounded-md px-3 py-2 text-left hover:bg-rule/60" onClick={() => onMove(null)}>
            All boards (top level)
          </button>
        </li>
        {options.map((f) => (
          <li key={f.id}>
            <button
              type="button"
              className="w-full truncate rounded-md py-2 pr-3 text-left hover:bg-rule/60"
              style={{ paddingLeft: 12 + (f.depth + 1) * 14 }}
              onClick={() => onMove(f.id)}
            >
              {f.name}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

function EmptyState({ results, shared, inFolder, onNew }: { results: boolean; shared: boolean; inFolder: boolean; onNew(): void }) {
  if (results) return <p className="text-pencil">No boards match that. Search looks at board names and the text inside boards.</p>;
  if (shared) return <p className="text-pencil">Boards other people share with you will appear here.</p>;
  return (
    <div className="max-w-md py-10">
      <p className="text-lg font-medium">{inFolder ? "This folder is empty." : "No boards yet."}</p>
      <p className="mt-1 text-pencil">
        Start a board, or drag boards here from other folders. Press <kbd className="rounded border border-rule px-1">N</kbd> any time to start one.
      </p>
      <Button variant="primary" className="mt-5" onClick={onNew}>
        New board
      </Button>
    </div>
  );
}
