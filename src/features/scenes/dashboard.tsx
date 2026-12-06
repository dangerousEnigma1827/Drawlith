"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { Button, buttonClass, IconButton, Keys } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Icon, type IconName } from "@/ui/icons";
import { DropMenu, type MenuEntry } from "@/ui/menu";
import { PromptDialog } from "@/ui/prompt-dialog";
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
import { AppBand, BandSearch } from "./app-band";
import { buildTree, descendants, flatten, pathTo } from "./folder-tree";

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

  const [ws, setWs] = useState<Workspace | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; items: SceneItem[] } | null>(null);
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem("drawlith:sort") as Sort | null) ?? "updated");
  useEffect(() => localStorage.setItem("drawlith:sort", sort), [sort]);
  // The board shown in the preview pane: the last one hovered or focused.
  const [focusId, setFocusId] = useState<string | null>(null);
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
  const folderMenu = (f: FolderItem, label = `Actions for ${f.name}`, visible = false) => (
    <ItemMenu
      label={label}
      visible={visible}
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

  const previewed = visibleScenes.find((s) => s.id === focusId) ?? visibleScenes[0] ?? null;
  const folderName = (id: string | null) => (id ? ws?.folders.find((f) => f.id === id)?.name : undefined);
  const topFolder = view === "mine" && !results ? (crumbs[0]?.id ?? null) : undefined;
  const current = !results && view === "mine" ? ws?.folders.find((f) => f.id === folderId) : undefined;
  const selecting = selected.size > 0;
  const empty = ws !== null && visibleFolders.length === 0 && visibleScenes.length === 0;

  // Up and down walk the index; the preview follows focus.
  const onListKey = (e: React.KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-row]")];
    const at = rows.findIndex((r) => r === document.activeElement);
    const next = rows[Math.min(rows.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)))];
    if (next) {
      e.preventDefault();
      next.focus();
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <AppBand email={email} onNew={newBoard} search={<BandSearch value={query} onChange={setQuery} inputRef={searchRef} />} />

      {/* Places: everything, each top-level folder, and what others shared. Drop boards on a place to move them there. */}
      <nav aria-label="Places" className="border-b border-rule">
        <div className="mx-auto flex max-w-[1600px] items-center gap-1 overflow-x-auto px-3 [scrollbar-width:none] sm:px-5 lg:px-8">
          <Place href="/" icon="boards" active={topFolder === null} count={boardsIn(null)} onDrop={(e) => onDropToFolder(null, e)}>
            All boards
          </Place>
          {tree.map((n) => (
            <Place key={n.id} href={`/?folder=${n.id}`} icon="folder" active={topFolder === n.id} count={boardsIn(n.id)} onDrop={(e) => onDropToFolder(n.id, e)}>
              {n.name}
            </Place>
          ))}
          <AriaButton
            isDisabled={offline}
            onPress={() => setPending({ kind: "new-folder" })}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] px-2.5 text-[14px] whitespace-nowrap text-muted outline-none data-[disabled]:opacity-40 data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-2 data-[hovered]:text-ink"
          >
            <Icon name="plus" size={16} />
            New folder
          </AriaButton>
          <span className="flex-1" />
          {(ws?.shared.length ?? 0) > 0 && (
            <Place href="/?view=shared" icon="user" active={view === "shared" && !results} count={ws?.shared.length}>
              Shared with you
            </Place>
          )}
          <Place href="/trash" icon="trash" active={false}>
            Trash
          </Place>
        </div>
      </nav>

      <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-end gap-x-6 gap-y-3 px-4 pt-8 pb-5 sm:px-5 lg:px-8">
        <div className="min-w-0 flex-1">
          {crumbs.length > 1 && !results && view === "mine" && (
            <p className="mb-1 flex flex-wrap items-center gap-1.5 text-[14px] text-muted">
              {crumbs.slice(0, -1).map((c, i) => (
                <span key={c.id} className="flex items-center gap-1.5">
                  {i > 0 && <Icon name="next" size={14} />}
                  <Link href={`/?folder=${c.id}`} className="hover:text-ink hover:underline">
                    {c.name}
                  </Link>
                </span>
              ))}
            </p>
          )}
          <h1 className="display text-[32px] leading-10 font-semibold [overflow-wrap:anywhere]">
            {results && <span className="text-muted">Results for </span>}
            {title}
          </h1>
          <p className="mt-1 h-5 text-[14px] text-muted">{ws ? summary : ""}</p>
        </div>
        <div className="flex items-center gap-1">
          {current && folderMenu(current, `Actions for the folder ${current.name}`, true)}
          {!results && (
            <DropMenu
              label="Sort boards"
              trigger={
                <AriaButton className="flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] px-3 text-[14px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-2 aria-expanded:bg-paper-2">
                  <span className="text-muted">Sort</span>
                  <span className="font-medium">{SORTS.find(([s]) => s === sort)?.[1]}</span>
                  <Icon name="down" size={16} className="text-muted" />
                </AriaButton>
              }
              items={SORTS.map(([id, label]) => ({ id, label, checked: id === sort ? true : undefined }))}
              onAction={(id) => setSort(id as Sort)}
            />
          )}
        </div>
      </div>

      {offline && (
        <p role="status" className="mx-auto mb-4 flex w-[calc(100%-2rem)] max-w-[1536px] items-center gap-3 rounded-[10px] bg-paper-2 px-4 py-3 text-[14px]">
          <Icon name="cloudOff" size={18} className="shrink-0 text-muted" />
          You&apos;re offline. Boards you&apos;ve opened on this device still work, and new boards sync later. Folders need a connection.
        </p>
      )}

      <main className="mx-auto grid w-full max-w-[1600px] flex-1 content-start items-start gap-8 px-2 pb-28 sm:px-3 lg:grid-cols-[minmax(0,1fr)_minmax(380px,42%)] lg:px-6">
        {ws === null ? (
          <Skeleton />
        ) : empty ? (
          <EmptyState query={results ? query.trim() : null} shared={view === "shared"} inFolder={!!folderId} onNew={newBoard} />
        ) : (
          <ul aria-label={results ? "Search results" : title} onKeyDown={onListKey} className="min-w-0">
            {visibleFolders.map((f) => (
              <FolderRow
                key={f.id}
                folder={f}
                count={boardsIn(f.id) + ws.folders.filter((c) => c.parentId === f.id).length}
                selected={selected.has(`f:${f.id}`)}
                selecting={selecting}
                onToggle={() => toggle(`f:${f.id}`)}
                onDragStart={(e) => dragPayload(`f:${f.id}`, e)}
                onDrop={(e) => onDropToFolder(f.id, e)}
                menu={folderMenu(f)}
              />
            ))}
            {visibleScenes.map((s) => (
              <BoardRow
                key={s.id}
                scene={s}
                where={results ? (s.role === "owner" ? (folderName(s.folderId) ?? "All boards") : "Shared with you") : undefined}
                meta={sceneMeta(s)}
                thumb={thumbs[s.id]}
                previewed={previewed?.id === s.id}
                selected={selected.has(`s:${s.id}`)}
                selecting={selecting}
                onToggle={() => toggle(`s:${s.id}`)}
                onFocus={() => setFocusId(s.id)}
                onDragStart={s.role === "owner" ? (e) => dragPayload(`s:${s.id}`, e) : undefined}
                menu={sceneMenu(s)}
              />
            ))}
          </ul>
        )}
        {previewed && !empty && (
          <Preview
            scene={previewed}
            thumb={thumbs[previewed.id]}
            where={previewed.role === "owner" ? (folderName(previewed.folderId) ?? "All boards") : "Shared with you"}
            offline={offline}
            onRename={() => setPending({ kind: "rename-scene", scene: previewed })}
            onDuplicate={() => void run(() => duplicateScene(previewed.id), "Duplicated")}
            onMove={() => setPending({ kind: "move", folderIds: [], sceneIds: [previewed.id] })}
            onTrash={() => void run(() => trashItems([], [previewed.id]), "Moved to the trash")}
          />
        )}
      </main>

      {/* Bulk actions and messages are instruments, floating at the bottom like the board's tray. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex flex-col items-center gap-2 px-3">
        {toast && (
          <div role="status" className="rise rounded-[10px] bg-inst px-4 py-2.5 text-[14px] text-on-inst shadow-inst">
            {toast}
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

const bulkButton =
  "flex h-9 items-center gap-2 rounded-[8px] px-3 font-medium whitespace-nowrap outline-none data-[disabled]:opacity-40 data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-inst-2";

/** Drag-and-drop target behaviour shared by places and folder rows. */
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

/** A place: a tab you can also drop boards on. */
function Place({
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
      className={`relative flex h-12 shrink-0 items-center gap-2 px-2.5 text-[14px] whitespace-nowrap outline-none focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-cobalt ${
        drop.over ? "bg-cobalt-soft text-cobalt" : active ? "font-semibold text-ink" : "text-muted hover:text-ink"
      }`}
    >
      <Icon name={icon} size={18} />
      {children}
      {count !== undefined && count > 0 && <span className="text-[13px] font-normal text-muted tabular-nums">{count}</span>}
      {active && <span aria-hidden="true" className="absolute inset-x-2.5 -bottom-px h-[2px] rounded-full bg-ink" />}
    </Link>
  );
}

/** Ctrl/⌘/Shift-click selects instead of opening. */
const selectClick = (onToggle: () => void) => (e: React.MouseEvent) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) {
    e.preventDefault();
    onToggle();
  }
};

const rowClass = (selected: boolean, previewed: boolean, over = false) =>
  `group relative flex min-h-16 items-center gap-2 rounded-[10px] px-2 ${selected || over ? "bg-cobalt-soft" : previewed ? "bg-paper-2" : "hover:bg-paper-2"}`;

function RowCheck({ label, on, selecting, onToggle }: { label: string; on: boolean; selecting: boolean; onToggle(): void }) {
  return (
    <label
      className={`grid size-7 shrink-0 cursor-pointer place-items-center ${
        on || selecting ? "" : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
      }`}
    >
      <span className="sr-only">Select {label}</span>
      <input type="checkbox" checked={on} onChange={onToggle} className="size-[18px] cursor-pointer accent-[var(--cobalt)]" />
    </label>
  );
}

function FolderRow({
  folder,
  count,
  selected,
  selecting,
  onToggle,
  onDragStart,
  onDrop,
  menu,
}: {
  folder: FolderItem;
  count: number;
  selected: boolean;
  selecting: boolean;
  onToggle(): void;
  onDragStart(e: React.DragEvent): void;
  onDrop(e: React.DragEvent): void;
  menu: ReactNode;
}) {
  const drop = useDropTarget(onDrop);
  return (
    <li draggable onDragStart={onDragStart} {...drop.props} className={rowClass(selected, false, drop.over)}>
      <RowCheck label={folder.name} on={selected} selecting={selecting} onToggle={onToggle} />
      <Link
        data-row
        href={`/?folder=${folder.id}`}
        onClick={selectClick(onToggle)}
        className="flex min-w-0 flex-1 items-center gap-4 self-stretch rounded-[8px] py-2 outline-none focus-visible:outline-2 focus-visible:outline-cobalt"
      >
        <span className="grid h-12 w-16 shrink-0 place-items-center rounded-[6px] bg-paper-3 text-muted">
          <Icon name="folder" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{folder.name}</span>
          <span className="block text-[13px] text-muted">{count === 0 ? "Empty folder" : `Folder · ${plural(count, "item")}`}</span>
        </span>
      </Link>
      <div className="w-9 shrink-0">{menu}</div>
    </li>
  );
}

function BoardRow({
  scene,
  where,
  meta,
  thumb,
  previewed,
  selected,
  selecting,
  onToggle,
  onFocus,
  onDragStart,
  menu,
}: {
  scene: SceneItem;
  /** Shown in search results, where boards come from many places. */
  where?: string;
  meta: string;
  thumb?: string;
  previewed: boolean;
  selected: boolean;
  selecting: boolean;
  onToggle(): void;
  onFocus(): void;
  onDragStart?(e: React.DragEvent): void;
  menu?: ReactNode;
}) {
  return (
    <li draggable={!!onDragStart} onDragStart={onDragStart} onMouseEnter={onFocus} className={rowClass(selected, previewed)}>
      <RowCheck label={scene.name} on={selected} selecting={selecting} onToggle={onToggle} />
      <Link
        data-row
        href={`/board?id=${scene.id}`}
        onClick={selectClick(onToggle)}
        onFocus={onFocus}
        className="flex min-w-0 flex-1 items-center gap-4 self-stretch rounded-[8px] py-2 outline-none focus-visible:outline-2 focus-visible:outline-cobalt"
      >
        <span className="grid h-12 w-16 shrink-0 place-items-center overflow-hidden rounded-[6px] border border-rule bg-paper">
          {thumb && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb} alt="" loading="lazy" className="size-full object-contain p-1" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{scene.name}</span>
          <span className="block truncate text-[13px] text-muted">
            {where && `${where} · `}
            {meta}
          </span>
        </span>
        {scene.role !== "owner" && <span className="hidden shrink-0 text-[13px] text-muted sm:block">{scene.role === "viewer" ? "Can view" : "Can edit"}</span>}
      </Link>
      <div className="w-9 shrink-0">{menu}</div>
    </li>
  );
}

/** The focused board, large enough to recognise, with what you can do to it. */
function Preview({
  scene,
  thumb,
  where,
  offline,
  onRename,
  onDuplicate,
  onMove,
  onTrash,
}: {
  scene: SceneItem;
  thumb?: string;
  where: string;
  offline: boolean;
  onRename(): void;
  onDuplicate(): void;
  onMove(): void;
  onTrash(): void;
}) {
  return (
    <aside aria-label="Preview" className="sticky top-24 hidden lg:block">
      <div
        className="grid aspect-[4/3] place-items-center overflow-hidden rounded-[12px] border border-rule"
        style={{
          backgroundColor: "var(--paper-2)",
          backgroundImage: "radial-gradient(var(--rule) 1px, transparent 1px)",
          backgroundSize: "16px 16px",
        }}
      >
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={scene.id} src={thumb} alt={`Preview of ${scene.name}`} className="fade size-full object-contain p-8" />
        ) : (
          <p className="px-8 text-center text-[14px] text-muted">
            {scene.localOnly ? "The preview appears once this board syncs." : "No preview yet. It appears after the board is next saved."}
          </p>
        )}
      </div>
      <h2 className="display mt-5 truncate text-[24px] leading-8 font-semibold">{scene.name}</h2>
      <p className="mt-1 text-[14px] text-muted">
        {where} · {scene.localOnly ? "On this device only" : `Edited ${ago(scene.updatedAt)}`} · Created {dateFmt.format(new Date(scene.createdAt))}
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Link href={`/board?id=${scene.id}`} className={buttonClass("primary", "md")}>
          Open board
          <Icon name="next" size={18} className="-mr-1" />
        </Link>
        {scene.role === "owner" && (
          <>
            <Button disabled={offline} onClick={onRename}>
              Rename
            </Button>
            <Button disabled={offline} icon="duplicate" onClick={onDuplicate}>
              Duplicate
            </Button>
            <Button disabled={offline} icon="folder" onClick={onMove}>
              Move
            </Button>
            <Button variant="danger" disabled={offline} icon="trash" onClick={onTrash}>
              Trash
            </Button>
          </>
        )}
      </div>
    </aside>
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
          className={`grid size-9 place-items-center rounded-[8px] text-muted outline-none aria-expanded:opacity-100 data-[disabled]:hidden data-[focus-visible]:opacity-100 data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-3 data-[hovered]:text-ink ${
            visible ? "" : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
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
  const row = "flex h-10 w-full items-center gap-2.5 truncate rounded-[8px] pr-3 text-left text-[14px] outline-none hover:bg-paper-2 focus-visible:bg-paper-2";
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
    <ul aria-busy="true" aria-label="Loading boards">
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} className="flex h-16 animate-pulse items-center gap-4 pl-11">
          <span className="h-12 w-16 rounded-[6px] bg-paper-2" />
          <span className="flex-1 space-y-2">
            <span className="block h-3.5 w-1/3 rounded-full bg-paper-2" />
            <span className="block h-3 w-1/5 rounded-full bg-paper-2" />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A few strokes on a sheet: the marks a board makes, with your pen (cobalt) still on it. */
function Sketch() {
  return (
    <svg width="180" height="120" viewBox="0 0 180 120" aria-hidden="true" className="shrink-0">
      <rect width="180" height="120" rx="12" fill="var(--paper-2)" />
      <rect x="22" y="30" width="56" height="38" rx="6" fill="none" stroke="var(--ink)" strokeWidth="2" />
      <path d="M84 49c14 0 22-2 33-9" fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" />
      <path d="M109 37l8 3-3 7" fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="122" y="24" width="38" height="38" rx="3" fill="var(--note)" />
      <path d="M28 92c10-8 20 6 30-2s18 4 28-2" fill="none" stroke="var(--muted)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="91" cy="87" r="4.5" fill="var(--cobalt)" />
    </svg>
  );
}

function EmptyState({ query, shared, inFolder, onNew }: { query: string | null; shared: boolean; inFolder: boolean; onNew(): void }) {
  const [title, body] =
    query !== null
      ? [`Nothing matches “${query}”.`, "Search looks at board names and the words written inside boards. Try a shorter word."]
      : shared
        ? ["Nothing shared with you yet.", "When someone sends you a board link and you open it, the board shows up here."]
        : inFolder
          ? ["This folder is empty.", "Start a board in it, or drag boards onto its name above."]
          : ["Your first board starts here.", "Boards save as you draw, keep working offline, and sync to your other devices."];
  return (
    <div className="flex flex-col items-start gap-6 px-2 pt-4 sm:flex-row sm:items-center lg:col-span-2">
      <Sketch />
      <div className="max-w-md">
        <p className="display text-[20px] leading-7 font-semibold">{title}</p>
        <p className="mt-1 text-[15px] text-muted">{body}</p>
        {query === null && !shared && (
          <div className="mt-5 flex items-center gap-3">
            <Button variant="primary" icon="plus" onClick={onNew}>
              New board
            </Button>
            <span className="flex items-center gap-1.5 text-[14px] text-muted">
              or press <Keys combo="N" />
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
