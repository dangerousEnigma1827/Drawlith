"use client";
/* eslint-disable react-hooks/immutability --
   Integration boundary: Excalidraw hands us an imperative API object and the realtime room arrives
   asynchronously; both are stored on the per-board session handle (`h`) and only read in callbacks. */

import "@excalidraw/excalidraw/index.css";
import {
  CaptureUpdateAction,
  Excalidraw,
  MainMenu,
  reconcileElements,
  restoreElements,
} from "@excalidraw/excalidraw";
import type { OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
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
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTheme } from "@/lib/theme";
import { hashBlob, blobToDataURL, prepareImage, SceneFiles } from "@/features/sync/files";
import { byIndex, type SyncElement } from "@/features/sync/merge";
import { colorFor, joinScene, type Peer, type PointerMessage, type SceneRoom } from "@/features/sync/realtime";
import { SceneSync, type SyncStatus } from "@/features/sync/scene-sync";
import { supabaseTransport } from "@/features/sync/supabase-transport";
import { sceneStore } from "@/lib/local/db";
import { loadLibrary, saveLibrary } from "./library";
import { insertStickyNote } from "./sticky-note";
import { exportPdf } from "./export-pdf";
import { uploadThumbnail } from "./thumbnail";
import { SyncPill } from "./sync-pill";
import { ShareDialog } from "./share-dialog";
import { HistoryPanel } from "./history-panel";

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

export default function BoardEditor(props: BoardEditorProps) {
  const { sceneId, role, isNew, me } = props;
  const canEdit = role !== "viewer";
  const [theme, setTheme] = useTheme();
  const [status, setStatus] = useState<SyncStatus>({ kind: "loading" });
  const [peers, setPeers] = useState<Peer[]>([]);
  const [name, setName] = useState(props.initialName);
  const [dialog, setDialog] = useState<null | "share" | "history">(null);
  const [sessionId] = useState(() => crypto.randomUUID());
  const collaborators = useRef(new Map<SocketId, Collaborator>());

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

    // Initial data comes from IndexedDB first, so the board opens instantly and offline.
    const initialData: Promise<ExcalidrawInitialDataState> = (async () => {
      const local = await sync.open({ name: props.initialName, folderId: props.folderId, createdRemotely: !isNew });
      const elements = restoreElements(local.elements as never, null);
      const imageIds = elements.flatMap((e) => (e.type === "image" && e.fileId && !e.isDeleted ? [e.fileId] : []));
      const loadedFiles = await files.load(imageIds);
      return {
        elements,
        appState: { ...(props.remoteAppState ?? {}), ...local.appState } as never,
        files: loadedFiles as never,
        libraryItems: me.isGuest ? [] : await loadLibrary(),
        scrollToContent: true,
      };
    })();

    return { files, sync, initialData, h };
  });
  const { sync: boardSync, files: boardFiles, h, initialData } = board;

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

  // Sticky note shortcut: N (unused by Excalidraw).
  useEffect(() => {
    if (!canEdit) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (target?.closest("input, textarea, [contenteditable=true]")) return;
      const api = h.api;
      if (!api) return;
      e.preventDefault();
      insertStickyNote(api);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [canEdit, h]);

  const onChange = useCallback(
    (elements: readonly OrderedExcalidrawElement[], appState: AppState, files: BinaryFiles) => {
      boardSync.localChange(elements as unknown as SyncElement[], pickAppState(appState));
      if (canEdit) void boardFiles.remember(files);
    },
    [canEdit, boardSync, boardFiles],
  );

  // Keep full-resolution images: register the file ourselves so Excalidraw skips its 1440px downscale.
  const generateIdForFile = useCallback(async (file: File) => {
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
  }, [h]);

  const onLibraryChange = useCallback(
    (items: LibraryItems) => {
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

  return (
    <div className="fixed inset-0">
      <Excalidraw
        excalidrawAPI={(api) => (h.api = api)}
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
        generateIdForFile={generateIdForFile}
        onLibraryChange={onLibraryChange}
        UIOptions={{
          canvasActions: { toggleTheme: false, saveToActiveFile: false },
        }}
        renderTopRightUI={() => (
          <div className="flex items-center gap-2">
            <SyncPill status={status} peers={peers} />
            {role === "owner" && (
              <button
                type="button"
                onClick={() => setDialog("share")}
                className="h-9 rounded-lg bg-graphite px-3 text-sm font-medium text-stone hover:opacity-90"
              >
                Share
              </button>
            )}
          </div>
        )}
      >
        <MainMenu>
          {!me.isGuest && (
            <MainMenu.ItemCustom>
              <Link href="/" className="flex h-8 w-full items-center rounded px-2 text-sm hover:bg-black/5 dark:hover:bg-white/10">
                Back to all boards
              </Link>
            </MainMenu.ItemCustom>
          )}
          {role === "owner" && (
            <MainMenu.Item
              onSelect={() => {
                const next = prompt("Rename board", name);
                if (next !== null) rename(next);
              }}
            >
              Rename board
            </MainMenu.Item>
          )}
          {canEdit && (
            <MainMenu.Item onSelect={() => h.api && insertStickyNote(h.api)} shortcut="N">
              Sticky note
            </MainMenu.Item>
          )}
          {canEdit && <MainMenu.Item onSelect={() => setDialog("history")}>Version history</MainMenu.Item>}
          <MainMenu.Separator />
          <MainMenu.DefaultItems.LoadScene />
          <MainMenu.DefaultItems.Export />
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.Item onSelect={() => h.api && void exportPdf(h.api, name)}>Export as PDF</MainMenu.Item>
          <MainMenu.Separator />
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.Help />
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.Separator />
          <MainMenu.Item onSelect={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? "Light mode" : "Dark mode"}
          </MainMenu.Item>
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </MainMenu>
      </Excalidraw>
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
      <ForbiddenNotice status={status} handles={h} name={name} />
    </div>
  );
}

/** Shown when the server refuses our changes (access revoked or board deleted). */
function ForbiddenNotice({
  status,
  handles,
  name,
}: {
  status: SyncStatus;
  handles: Handles;
  name: string;
}) {
  if (status.kind !== "forbidden") return null;
  const download = async () => {
    const api = handles.api;
    if (!api) return;
    const { serializeAsJSON } = await import("@excalidraw/excalidraw");
    const json = serializeAsJSON(api.getSceneElements(), api.getAppState(), api.getFiles(), "local");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = `${name || "board"}.excalidraw`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div role="alert" className="fixed inset-x-0 bottom-6 z-50 mx-auto w-fit max-w-[90vw] rounded-lg bg-graphite px-4 py-3 text-sm text-stone shadow-lg">
      Your changes can't be saved to this board anymore. Access may have been removed.{" "}
      <button type="button" className="ml-2 underline" onClick={download}>
        Download a copy
      </button>
    </div>
  );
}
