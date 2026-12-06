"use client";
/* eslint-disable react-hooks/immutability --
   Integration boundary: Excalidraw hands us an imperative API object and the realtime room arrives
   asynchronously; both are stored on the per-board session handle (`h`) and only read in callbacks. */

import "@excalidraw/excalidraw/index.css";
import {
  CaptureUpdateAction,
  Excalidraw,
  loadFromBlob,
  reconcileElements,
  restoreElements,
  serializeAsJSON,
} from "@excalidraw/excalidraw";
import type { ExcalidrawElement, OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type {
  AppState,
  BinaryFiles,
  Collaborator,
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
  LibraryItems,
  SocketId,
} from "@excalidraw/excalidraw/types";
import type { RemoteExcalidrawElement } from "@excalidraw/excalidraw/data/reconcile";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PressEvent } from "react-aria-components";
import { useTheme } from "@/lib/theme";
import { useMedia } from "@/lib/use-media";
import { kv, sceneStore } from "@/lib/local/db";
import { hashBlob, blobToDataURL, prepareImage, SceneFiles } from "@/features/sync/files";
import { byIndex, type SyncElement } from "@/features/sync/merge";
import { colorFor, joinScene, type Peer, type PointerMessage, type SceneRoom } from "@/features/sync/realtime";
import { SceneSync, type SyncStatus } from "@/features/sync/scene-sync";
import { supabaseTransport } from "@/features/sync/supabase-transport";
import type { Workspace } from "@/features/scenes/api";
import { Button } from "@/ui/button";
import type { MenuEntry } from "@/ui/menu";
import { loadLibrary, saveLibrary } from "./library";
import { insertStickyNote } from "./sticky-note";
import { uploadThumbnail } from "./thumbnail";
import { ShareDialog } from "./share-dialog";
import { HistoryPanel } from "./history-panel";
import { connectEngine, type Engine } from "./engine";
import { DEFAULT_PEN, penToAppState, readUi, type EditorUi, type Pen } from "./editor-ui";
import { ToolRail } from "./chrome/tool-rail";
import { BACKGROUNDS, Inspector } from "./chrome/inspector";
import { LibraryPanel } from "./chrome/library-panel";
import { StatusBar } from "./chrome/status-bar";
import { TopBar } from "./chrome/top-bar";
import { ContextMenu, takeContextMenu, type MenuState } from "./chrome/context-menu";
import { CommandPalette, type Command } from "./chrome/command-palette";
import { ExportDialog } from "./chrome/export-dialog";
import { ShortcutsDialog } from "./chrome/shortcuts-dialog";
import { MOD, SHIFT } from "./chrome/keys";

export type SceneRole = "owner" | "editor" | "viewer";

interface Handles {
  api: ExcalidrawImperativeAPI | null;
  room: SceneRoom | null;
  pullHintAfterPush: boolean;
  setStatus: ((s: SyncStatus) => void) | null;
}

export interface BoardEditorProps {
  sceneId: string;
  role: SceneRole;
  /** Scene exists only locally so far (created offline or just now). */
  isNew: boolean;
  initialName: string;
  folderId: string | null;
  remoteAppState?: Record<string, unknown> | null;
  me: { userId: string; name: string; isGuest: boolean };
  onRename?(name: string): void;
}

const PERSISTED_APP_STATE = ["viewBackgroundColor", "gridSize", "gridStep", "gridModeEnabled"] as const;

function pickAppState(appState: AppState) {
  const out: Record<string, unknown> = {};
  for (const k of PERSISTED_APP_STATE) out[k] = appState[k];
  return out;
}

/** The style you last drew with follows you across boards on this device. */
const PEN_KEY = "drawlith:pen";
function savedPen(): Pen {
  try {
    return { ...DEFAULT_PEN, ...(JSON.parse(localStorage.getItem(PEN_KEY) ?? "{}") as Partial<Pen>) };
  } catch {
    return DEFAULT_PEN;
  }
}

const PANEL_KEY = "drawlith:panel";

type DialogName = null | "share" | "history" | "export" | "shortcuts" | "commands" | "find";

export default function BoardEditor(props: BoardEditorProps) {
  const { sceneId, role, isNew, me } = props;
  const canEdit = role !== "viewer";
  const router = useRouter();
  const [theme, setTheme] = useTheme();
  const narrow = useMedia("(max-width: 767px)");
  const [status, setStatus] = useState<SyncStatus>({ kind: "loading" });
  const [peers, setPeers] = useState<Peer[]>([]);
  const [name, setName] = useState(props.initialName);
  const [dialog, setDialog] = useState<DialogName>(null);
  const [sessionId] = useState(() => crypto.randomUUID());
  const collaborators = useRef(new Map<SocketId, Collaborator>());
  const stage = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [engineFailed, setEngineFailed] = useState(false);
  const [ui, setUi] = useState<EditorUi | null>(null);
  const uiKey = useRef("");
  const [menu, setMenu] = useState<MenuState>(null);
  const [tab, setTab] = useState<"style" | "library">("style");
  const [panelOpen, setPanelOpen] = useState(() => localStorage.getItem(PANEL_KEY) !== "0");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [libraryItems, setLibraryItems] = useState<LibraryItems>([]);
  const [folderName, setFolderName] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Created once per mounted board (the editor is keyed by scene id). Callbacks read refs lazily.
  const [board] = useState(() => {
    const files = new SceneFiles(sceneId, canEdit);
    /** Live handles filled in after mount (editor API, realtime room). Read only inside callbacks. */
    const h: Handles = { api: null, room: null, pullHintAfterPush: false, setStatus: null };

    /** Make sure every image element has its file loaded. */
    const loadMissingFiles = async (elements: readonly { type: string; fileId?: unknown; isDeleted?: boolean }[]) => {
      const api = h.api;
      if (!api) return;
      const have = api.getFiles();
      const missing = elements
        .filter((e) => e.type === "image" && typeof e.fileId === "string" && !e.isDeleted && !have[e.fileId])
        .map((e) => e.fileId as string);
      if (!missing.length) return;
      const loaded = await files.load(missing);
      if (loaded.length) api.addFiles(loaded);
    };

    const applyRemote = (remote: SyncElement[], appState?: Record<string, unknown>) => {
      const api = h.api;
      if (!api) return;
      const restored = restoreElements(remote as never, null) as unknown as RemoteExcalidrawElement[];
      // Deterministic order for equal fractional indices: every client repairs ties identically,
      // so concurrent inserts converge instead of re-indexing each other back and forth.
      const merged = [...reconcileElements(api.getSceneElementsIncludingDeleted(), restored, api.getAppState())].sort(
        byIndex as never,
      );
      api.updateScene({
        elements: merged,
        ...(appState ? { appState: appState as Partial<AppState> as never } : {}),
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      void loadMissingFiles(restored);
    };

    const sync = new SceneSync({
      sceneId,
      store: sceneStore,
      transport: supabaseTransport,
      readOnly: !canEdit,
      onRemote: applyRemote,
      onStatus: (s) => h.setStatus?.(s),
      onLocalChange: (delta) => {
        if (h.room && !h.room.sendElements(delta)) h.pullHintAfterPush = true;
      },
      onPushed: () => {
        if (h.pullHintAfterPush) {
          h.pullHintAfterPush = false;
          h.room?.sendPullHint();
        }
        void files.upload().catch(() => {});
      },
    });

    const library: Promise<LibraryItems> = me.isGuest ? Promise.resolve([]) : loadLibrary();

    // Initial data comes from IndexedDB first, so the board opens instantly and offline.
    const initialData: Promise<ExcalidrawInitialDataState> = (async () => {
      const local = await sync.open({ name: props.initialName, folderId: props.folderId, createdRemotely: !isNew });
      const elements = restoreElements(local.elements as never, null);
      const imageIds = elements.flatMap((e) => (e.type === "image" && e.fileId && !e.isDeleted ? [e.fileId] : []));
      const loadedFiles = await files.load(imageIds);
      return {
        elements,
        appState: {
          viewBackgroundColor: BACKGROUNDS[0][0],
          ...penToAppState(savedPen()),
          ...(props.remoteAppState ?? {}),
          ...local.appState,
        } as never,
        files: loadedFiles as never,
        libraryItems: await library,
        scrollToContent: true,
      };
    })();

    return { files, sync, initialData, h, library };
  });
  const { sync: boardSync, files: boardFiles, h, initialData, library } = board;

  // Network: first sync, realtime, reconnect handling.
  useEffect(() => {
    const sync = boardSync;
    let room: SceneRoom | null = null;
    let disposed = false;
    h.setStatus = setStatus;

    void (async () => {
      await initialData;
      if (disposed) return;
      h.setStatus?.(sync.getStatus());
      await sync.flush();
      await sync.pull();
      void boardFiles.upload().catch(() => {});
      if (isNew && navigator.onLine === false) return;
      try {
        room = await joinScene(sceneId, { sessionId, userId: me.userId, name: me.name, color: colorFor(me.userId) }, canEdit, {
          onPeers: (list) => {
            setPeers(list);
            const next = new Map<SocketId, Collaborator>();
            for (const p of list) {
              const prev = collaborators.current.get(p.sessionId as SocketId);
              next.set(p.sessionId as SocketId, {
                ...prev,
                username: p.name,
                color: { background: p.color, stroke: p.color },
              });
            }
            collaborators.current = next;
            h.api?.updateScene({ collaborators: next });
          },
          onPointer: (msg: PointerMessage) => {
            const prev = collaborators.current.get(msg.sessionId as SocketId);
            if (!prev) return;
            collaborators.current.set(msg.sessionId as SocketId, {
              ...prev,
              pointer: { x: msg.x, y: msg.y, tool: msg.tool },
              button: msg.button,
              selectedElementIds: msg.selectedElementIds,
            });
            h.api?.updateScene({ collaborators: new Map(collaborators.current) });
          },
          onElements: (els) => sync.receiveBroadcast(els),
          onPullHint: () => void sync.pull(),
          onConnection: () => {},
        });
        if (disposed) void room.leave();
        else h.room = room;
      } catch {
        // Realtime is optional; sync still works through push/pull.
      }
    })();

    const online = () => {
      void sync.reconnect();
      void boardFiles.upload().catch(() => {});
    };
    const hide = () => {
      if (document.visibilityState === "hidden") {
        void sync.persist();
        void sync.flush();
      }
    };
    const pagehide = () => void sync.persist();
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", pagehide);
    return () => {
      disposed = true;
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", pagehide);
      h.room = null;
      void room?.leave();
      h.setStatus = null;
      void sync.flush().finally(() => sync.pause());
    };
  }, [boardSync, boardFiles, h, initialData, sceneId, sessionId, canEdit, isNew, me.userId, me.name]);

  // Thumbnail: regenerate a few seconds after the board settles into "synced".
  useEffect(() => {
    if (!canEdit || status.kind !== "synced") return;
    const t = setTimeout(() => {
      const api = h.api;
      if (api) void uploadThumbnail(sceneId, api).catch(() => {});
    }, 4000);
    return () => clearTimeout(t);
  }, [status, canEdit, sceneId, h]);
  // The library panel shows the same items the engine was given.
  useEffect(() => {
    void library.then(setLibraryItems);
  }, [library]);

  // Folder name for the location path, from the dashboard's offline copy.
  useEffect(() => {
    if (!props.folderId || me.isGuest) return;
    void kv.get<Workspace>("workspace").then((w) => setFolderName(w?.folders.find((f) => f.id === props.folderId)?.name ?? null));
  }, [props.folderId, me.isGuest]);

  useEffect(() => {
    localStorage.setItem(PANEL_KEY, panelOpen ? "1" : "0");
  }, [panelOpen]);

  const engineRef = useRef<Engine | null>(null);
  const attach = useCallback(
    (api: ExcalidrawImperativeAPI) => {
      h.api = api;
      let tries = 0;
      const connect = () => {
        const el = stage.current;
        if (!el) return void setTimeout(connect, 30);
        connectEngine(api, el).then(
          (e) => {
            engineRef.current = e;
            setEngine(e);
          },
          () => (++tries < 30 ? setTimeout(connect, 50) : setEngineFailed(true)),
        );
      };
      setTimeout(connect, 0);
    },
    [h],
  );

  const lastPen = useRef("");
  const onChange = useCallback(
    (elements: readonly OrderedExcalidrawElement[], appState: AppState, files: BinaryFiles) => {
      boardSync.localChange(elements as unknown as SyncElement[], pickAppState(appState));
      if (canEdit) void boardFiles.remember(files);
      if (appState.isLoading) return;
      const next = readUi(elements, appState);
      if (next.key !== uiKey.current) {
        uiKey.current = next.key;
        setUi(next);
        const pen = JSON.stringify(next.current);
        if (canEdit && pen !== lastPen.current) {
          lastPen.current = pen;
          localStorage.setItem(PEN_KEY, pen);
        }
      }
      const opened = appState.contextMenu;
      if (opened && engineRef.current) {
        const e = engineRef.current;
        queueMicrotask(() => setMenu(takeContextMenu(e, opened)));
      }
    },
    [canEdit, boardSync, boardFiles],
  );

  // Keep full-resolution images: register the file ourselves so Excalidraw skips its 1440px downscale.
  const generateIdForFile = useCallback(
    async (file: File) => {
      const prepared = await prepareImage(file);
      const id = await hashBlob(prepared);
      h.api?.addFiles([
        {
          id: id as never,
          mimeType: prepared.type as never,
          dataURL: (await blobToDataURL(prepared)) as never,
          created: Date.now(),
        },
      ]);
      return id;
    },
    [h],
  );

  const onLibraryChange = useCallback(
    (items: LibraryItems) => {
      setLibraryItems(items);
      if (!me.isGuest) void saveLibrary(items);
    },
    [me.isGuest],
  );

  const rename = useCallback(
    (next: string) => {
      const clean = next.trim().slice(0, 200) || "Untitled";
      setName(clean);
      boardSync.rename(clean);
      props.onRename?.(clean);
    },
    [props, boardSync],
  );

  const run = useCallback((action: string, value?: unknown) => void engine?.run(action, value), [engine]);
  /** After a pointer click on Drawlith's chrome, keys go back to the canvas; keyboard users keep their place. */
  const refocus = useCallback((e?: PressEvent) => {
    if (!e || e.pointerType !== "keyboard") engineRef.current?.focus();
  }, []);
  const togglePanel = useCallback(() => setPanelOpen((o) => !o), []);

  const setTool = useCallback(
    (type: string, e?: PressEvent) => {
      const api = h.api;
      if (!api) return;
      if (type === "sticky") {
        insertStickyNote(api);
        api.setActiveTool({ type: "selection" });
      } else api.setActiveTool({ type } as never);
      if (type !== "image") refocus(e);
    },
    [h, refocus],
  );

  const openFile = useCallback(
    async (file: File) => {
      const api = h.api;
      if (!api) return;
      try {
        const data = await loadFromBlob(file, api.getAppState(), api.getSceneElements());
        if (data.files) api.addFiles(Object.values(data.files));
        api.updateScene({
          elements: data.elements,
          appState: { viewBackgroundColor: data.appState.viewBackgroundColor } as never,
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
        api.scrollToContent(undefined, { fitToContent: true });
        api.setToast({ message: `Opened ${file.name}. Undo brings back what was here before.`, duration: 6000, closable: true });
      } catch {
        api.setToast({ message: `${file.name} isn't a board file Drawlith can open.`, closable: true });
      }
    },
    [h],
  );

  // Drawlith's own shortcuts, taken before the engine sees them.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=true]")) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      let handled = true;
      if (mod && (key === "/" || (e.shiftKey && key === "p"))) setDialog("commands");
      else if (mod && !e.shiftKey && key === "f") setDialog("find");
      else if (mod && e.shiftKey && key === "e") setDialog("export");
      else if (mod && !e.shiftKey && key === "o") {
        if (canEdit) fileInput.current?.click();
      } else if (mod && key === ".") togglePanel();
      else if (e.altKey && key === "/") {
        // The engine's statistics panel is part of its hidden interface.
      } else if (mod || e.altKey) handled = false;
      else if (e.key === "?") setDialog("shortcuts");
      else if (key === "n" && canEdit) setTool("sticky");
      else handled = false;
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [canEdit, setTool, togglePanel]);

  /* eslint-disable react-hooks/refs -- these callbacks only run from the palette's event handlers, never during render */
  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [];
    const add = (id: string, label: string, fn: () => void, icon?: Command["icon"], shortcut?: string) =>
      list.push({ id, label, run: fn, icon, shortcut });
    if (canEdit) {
      const tools: [string, string, Command["icon"], string][] = [
        ["selection", "Select", "select", "V"],
        ["rectangle", "Rectangle", "rectangle", "R"],
        ["diamond", "Diamond", "diamond", "D"],
        ["ellipse", "Ellipse", "ellipse", "O"],
        ["arrow", "Arrow", "arrow", "A"],
        ["line", "Line", "line", "L"],
        ["freedraw", "Draw", "draw", "P"],
        ["text", "Text", "text", "T"],
        ["sticky", "Sticky note", "sticky", "N"],
        ["frame", "Frame", "frame", "F"],
        ["image", "Insert image", "image", "9"],
        ["eraser", "Eraser", "eraser", "E"],
      ];
      for (const [type, label, icon, key] of tools) add(`tool-${type}`, label, () => setTool(type), icon, key);
      add("undo", "Undo", () => run("undo"), "undo", `${MOD}Z`);
      add("redo", "Redo", () => run("redo"), "redo", `${MOD}${SHIFT}Z`);
      add("select-all", "Select all", () => run("selectAll"), "select", `${MOD}A`);
      add("duplicate", "Duplicate selection", () => run("duplicateSelection"), "duplicate", `${MOD}D`);
      add("group", "Group selection", () => run("group"), "group", `${MOD}G`);
      add("ungroup", "Ungroup", () => run("ungroup"), "ungroup", `${MOD}${SHIFT}G`);
      add("add-library", "Add selection to library", () => run("addToLibrary"), "library");
      add("delete", "Delete selection", () => run("deleteSelectedElements"), "trash", "Del");
      add("open", "Open a file", () => fileInput.current?.click(), "open", `${MOD}O`);
    }
    add("pan", "Pan", () => setTool("hand"), "hand", "H");
    add("laser", "Laser pointer", () => setTool("laser"), "laser", "K");
    add("export", "Export", () => setDialog("export"), "export", `${MOD}${SHIFT}E`);
    add("copy-png", "Copy as PNG", () => run("copyAsPng"), "image");
    add("zoom-in", "Zoom in", () => run("zoomIn"), "plus", `${MOD}+`);
    add("zoom-out", "Zoom out", () => run("zoomOut"), "minus", `${MOD}−`);
    add("zoom-reset", "Zoom to 100%", () => run("resetZoom"), "search", `${SHIFT}0`);
    add("zoom-fit", "Fit everything", () => run("zoomToFit"), "fit", `${SHIFT}1`);
    add("grid", "Show or hide grid", () => run("gridMode"), "grid", `${MOD}'`);
    add("snap", "Snap to objects on or off", () => run("objectsSnapMode"), "magnet");
    add("theme", theme === "dark" ? "Switch to light theme" : "Switch to dark theme", () => setTheme(theme === "dark" ? "light" : "dark"), theme === "dark" ? "sun" : "moon");
    if (canEdit) add("panel", "Show or hide the side panel", togglePanel, "sidebar", `${MOD}.`);
    if (canEdit) add("history", "Version history", () => setDialog("history"), "history");
    if (role === "owner") add("share", "Share board", () => setDialog("share"), "user");
    add("shortcuts", "Keyboard shortcuts", () => setDialog("shortcuts"), "keyboard", "?");
    if (!me.isGuest) add("boards", "Go to all boards", () => router.push("/"), "boards");
    return list;
  }, [canEdit, role, me.isGuest, theme, setTheme, setTool, run, togglePanel, router]);
  /* eslint-enable react-hooks/refs */

  const menuItems: MenuEntry[] = [
    ...(canEdit
      ? ([
          { id: "open", label: "Open a file…", icon: "open", shortcut: `${MOD}O` },
          { id: "image", label: "Insert image…", icon: "image", shortcut: "9" },
        ] as const)
      : []),
    { id: "export", label: "Export…", icon: "export", shortcut: `${MOD}${SHIFT}E` },
    "separator",
    { id: "find", label: "Find on board", icon: "search", shortcut: `${MOD}F` },
    { id: "commands", label: "Command palette", icon: "command", shortcut: `${MOD}/` },
    { id: "shortcuts", label: "Keyboard shortcuts", icon: "keyboard", shortcut: "?" },
    "separator",
    ...(canEdit && narrow ? ([{ id: "history", label: "Version history", icon: "history" }] as const) : []),
    { id: "grid", label: "Show grid", icon: "grid", checked: ui?.gridOn },
    { id: "snap", label: "Snap to objects", icon: "magnet", checked: ui?.snapOn },
    { id: "theme", label: theme === "dark" ? "Light theme" : "Dark theme", icon: theme === "dark" ? "sun" : "moon" },
    ...(me.isGuest ? [] : (["separator", { id: "boards", label: "All boards", icon: "boards" }] as const)),
  ];
  const onMenu = (id: string) => {
    if (id === "open") fileInput.current?.click();
    else if (id === "image") setTool("image");
    else if (id === "grid") run("gridMode");
    else if (id === "snap") run("objectsSnapMode");
    else if (id === "theme") setTheme(theme === "dark" ? "light" : "dark");
    else if (id === "boards") router.push(props.folderId ? `/?folder=${props.folderId}` : "/");
    else setDialog(id as DialogName);
  };

  const all = useMemo(() => {
    void ui;
    return new Map<string, ExcalidrawElement>((h.api?.getSceneElementsIncludingDeleted() ?? []).map((e) => [e.id, e]));
  }, [ui, h]);

  const rail = (
    <ToolRail
      tool={ui?.tool ?? "selection"}
      locked={ui?.locked ?? false}
      canEdit={canEdit}
      narrow={narrow}
      penDetected={ui?.penDetected ?? false}
      penMode={ui?.penMode ?? false}
      onTool={setTool}
      onLock={(e) => {
        engine?.app.toggleLock("ui");
        refocus(e);
      }}
      onPenMode={(e) => {
        engine?.app.togglePenMode(!ui?.penMode);
        refocus(e);
      }}
    />
  );

  const panel =
    engine && ui ? (
      <>
        <div role="tablist" aria-label="Side panel" className="flex h-10 shrink-0 items-center gap-1 border-b border-rule px-2">
          {(["style", "library"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              data-on={tab === t ? "true" : undefined}
              onClick={() => setTab(t)}
              style={{ "--swipe-inset": "8px 3px 7px" } as React.CSSProperties}
              className={`swipe h-8 px-2.5 text-[13px] font-semibold ${tab === t ? "" : "text-muted hover:text-ink"}`}
            >
              {t === "style" ? "Style" : "Library"}
            </button>
          ))}
          {narrow && (
            <button type="button" onClick={() => setSheetOpen(false)} className="ml-auto h-8 px-2 text-[13px] font-medium text-muted">
              Done
            </button>
          )}
        </div>
        <div role="tabpanel" aria-label={tab === "style" ? "Style" : "Library"} className="min-h-0 flex-1 overflow-y-auto p-4">
          {tab === "style" ? (
            <Inspector ui={ui} all={all} run={run} onPointerDone={refocus} />
          ) : (
            <LibraryPanel engine={engine} items={libraryItems} hasSelection={ui.selected.length > 0} onPointerDone={() => refocus()} />
          )}
        </div>
      </>
    ) : null;

  const showPanel = canEdit && panelOpen && !narrow;
  return (
    <div
      className="fixed inset-0 grid bg-bed text-ink"
      style={{
        gridTemplateRows: narrow ? "auto minmax(0,1fr) auto" : "auto minmax(0,1fr) auto",
        gridTemplateColumns: narrow ? "minmax(0,1fr)" : `auto minmax(0,1fr) ${showPanel ? "264px" : ""}`,
      }}
    >
      <div style={{ gridColumn: "1 / -1" }}>
        <TopBar
          name={name}
          folder={props.folderId && folderName ? { id: props.folderId, name: folderName } : null}
          canRename={role === "owner"}
          onRename={rename}
          showBack={!me.isGuest}
          status={status}
          peers={peers}
          narrow={narrow}
          onShare={role === "owner" ? () => setDialog("share") : undefined}
          onHistory={canEdit ? () => setDialog("history") : undefined}
          panel={canEdit ? { open: panelOpen, toggle: togglePanel } : undefined}
          menu={menuItems}
          onMenu={onMenu}
          onUndo={canEdit ? () => run("undo") : undefined}
          onRedo={canEdit ? () => run("redo") : undefined}
        />
      </div>

      {!narrow && rail}

      <div ref={stage} className="engine relative min-h-0 min-w-0 overflow-hidden">
        <Excalidraw
          excalidrawAPI={attach}
          initialData={initialData}
          onChange={onChange}
          onPointerUpdate={({ pointer, button }) => {
            h.room?.sendPointer({
              x: pointer.x,
              y: pointer.y,
              tool: pointer.tool,
              button,
              selectedElementIds: h.api?.getAppState().selectedElementIds as Record<string, true> | undefined,
            });
          }}
          isCollaborating={peers.length > 0}
          viewModeEnabled={!canEdit}
          theme={theme}
          name={name}
          autoFocus
          aiEnabled={false}
          generateIdForFile={generateIdForFile}
          onLibraryChange={onLibraryChange}
          UIOptions={{ canvasActions: { toggleTheme: false, saveToActiveFile: false } }}
        />
        {menu && engine && ui && (
          <ContextMenu state={menu} engine={engine} selected={ui.selected} ui={ui} onClose={() => setMenu(null)} />
        )}
        {ui?.count === 0 && canEdit && <EmptyBoardHint />}
        {narrow && canEdit && engine && !sheetOpen && (
          <Button variant="outline" size="md" icon="sidebar" className="absolute right-3 bottom-3 z-10 shadow-pop" onClick={() => setSheetOpen(true)}>
            {ui?.selected.length ? "Style" : "Panel"}
          </Button>
        )}
        {engineFailed && (
          <p role="alert" className="absolute inset-x-0 top-3 z-10 mx-auto w-fit max-w-[90%] rounded-[4px] bg-ink px-3 py-2 text-[13px] text-bed">
            Some editing controls didn't start. Drawing still works; reload the page to try again.
          </p>
        )}
      </div>

      {showPanel && (
        <aside aria-label="Style and library" className="flex min-h-0 flex-col border-l border-rule bg-bed">
          {panel}
        </aside>
      )}

      <div style={{ gridColumn: "1 / -1" }}>
        {narrow ? rail : ui && <StatusBar ui={ui} canEdit={canEdit} run={run} onShortcuts={() => setDialog("shortcuts")} />}
      </div>

      {narrow && sheetOpen && panel && (
        <aside aria-label="Style and library" className="sheet-in fixed inset-x-0 bottom-0 z-40 flex max-h-[60dvh] flex-col rounded-t-[8px] border-t border-rule bg-bed shadow-pop">
          {panel}
        </aside>
      )}

      <input
        ref={fileInput}
        type="file"
        accept=".excalidraw,.json,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void openFile(file);
        }}
      />

      {dialog === "share" && <ShareDialog sceneId={sceneId} onClose={() => setDialog(null)} />}
      {dialog === "history" && (
        <HistoryPanel
          sceneId={sceneId}
          onClose={() => setDialog(null)}
          onRestored={async () => {
            await boardSync.pull();
            h.room?.sendPullHint();
          }}
          flush={() => boardSync.flush()}
        />
      )}
      {dialog === "export" && h.api && <ExportDialog api={h.api} name={name} onClose={() => setDialog(null)} />}
      {dialog === "shortcuts" && <ShortcutsDialog onClose={() => setDialog(null)} />}
      {(dialog === "commands" || dialog === "find") && h.api && (
        <CommandPalette api={h.api} commands={commands} mode={dialog === "find" ? "find" : "commands"} onClose={() => setDialog(null)} />
      )}
      <ForbiddenNotice status={status} handles={h} name={name} />
    </div>
  );
}

/** A first-board nudge drawn where the work goes; it disappears with the first shape. */
function EmptyBoardHint() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
      <div className="max-w-xs text-center text-[13px] leading-5 text-muted">
        <p className="text-[15px] font-semibold text-ink">A blank plate</p>
        <p className="mt-1">
          Pick a tool on the left, or press <kbd className="font-semibold text-ink">R</kbd> for a rectangle,{" "}
          <kbd className="font-semibold text-ink">T</kbd> for text, <kbd className="font-semibold text-ink">N</kbd> for a sticky note.
        </p>
      </div>
    </div>
  );
}

/** Shown when the server refuses our changes (access revoked or board deleted). */
function ForbiddenNotice({ status, handles, name }: { status: SyncStatus; handles: Handles; name: string }) {
  if (status.kind !== "forbidden") return null;
  const download = () => {
    const api = handles.api;
    if (!api) return;
    const json = serializeAsJSON(api.getSceneElements(), api.getAppState(), api.getFiles(), "local");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = `${name || "board"}.excalidraw`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div role="alert" className="fixed inset-x-0 top-14 z-50 mx-auto flex w-fit max-w-[92vw] items-center gap-3 rounded-[4px] bg-ink py-2 pr-2 pl-3.5 text-[13px] text-bed shadow-pop">
      <span>Changes here can't be saved anymore. Your access may have been removed.</span>
      <button type="button" onClick={download} className="h-7 shrink-0 rounded-[3px] bg-highlight px-2.5 font-semibold text-on-highlight">
        Download a copy
      </button>
    </div>
  );
}
