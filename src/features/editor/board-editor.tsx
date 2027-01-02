"use client";
/* eslint-disable react-hooks/immutability --
   Integration boundary: Excalidraw hands us an imperative API object and the realtime room arrives
   asynchronously; both are stored on the per-board session handle (`h`) and only read in callbacks. */

import "@excalidraw/excalidraw/index.css";
import {
  CaptureUpdateAction,
  Excalidraw,
  getCommonBounds,
  loadFromBlob,
  newElementWith,
  reconcileElements,
  restoreElements,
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
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { PressEvent } from "react-aria-components";
import { useTheme } from "@/lib/theme";
import { readPreferences, usePreferences } from "@/lib/preferences";
import { boardIsLight, inkStaysDark, installDarkCanvas } from "./dark-canvas";
import { ShapeOverlay } from "./chrome/shape-overlay";
import { toolOf } from "./chrome/shape-picker";
import { nameOfSelection } from "./element-name";
import { setTarget } from "./chrome/per-frame";
import { isShapeLabel, keepBoxesHidden, shapeById, SHAPES, withSides } from "./shapes";
import { capsOf, has, isDrawingTool, permits } from "./capabilities";
import { changeFill, type FillChange } from "./fill";
import { DEFAULT_HIGHLIGHTER, highlighterAppState, resizeHighlights, tagStroke, type Highlighter, type HighlightSize } from "./highlighter";
import { download } from "@/lib/download";
import { useMedia, useViewportWidth } from "@/lib/use-media";
import { kv, sceneStoreOf } from "@/lib/local/db";
import { hashBlob, blobToDataURL, prepareImage, SceneFiles } from "@/features/sync/files";
import { byIndex, restoreInPlace, type SyncElement } from "@/features/sync/merge";
import { colorFor, joinScene, type Peer, type PointerMessage, type SceneRoom } from "@/features/sync/realtime";
import { SceneSync, type SyncStatus } from "@/features/sync/scene-sync";
import { onRecovery, supabaseTransport } from "@/features/sync/supabase-transport";
import type { Workspace } from "@/features/scenes/api";
import { TOAST_MS } from "@/lib/toast";
import { IconButton, Keys } from "@/ui/button";
import { Icon } from "@/ui/icons";
import type { MenuEntry } from "@/ui/menu";
import { boardFile, fileElements, settingsInFile } from "./board-file";
import { BOARD_SETTINGS, savedSettings, type BoardSettings } from "@/features/sync/board-settings";
import { loadLibrary, refreshLibrary, saveLibrary } from "./library";
import { activateRichBlock, insertRichBlock, RichBlock } from "@/features/docs/canvas-block";
import { BLOCK_LINK, isRichBlock } from "@/features/docs/rich-flatten";
import { insertStickyNote, insertTextBox, isNoteSheet, NOTE_COLORS, NOTE_FIT, recolorNotes } from "./sticky-note";
import { canFit, fitScene, PAD, rewrap, withMode, type FitMode } from "./autosize";
import { installClickToEdit } from "./click-to-edit";
import { containerOf, inkFor, isContainer, isNoteSheet as isNote, isTextBox, labelOf, membersOf, nextTextSpot, partsOf, reink, selectedContainer, BOARD_INK } from "./containers";
import { installTextShortcuts } from "./text-shortcuts";
import { focusWords, installTextFormat, selection } from "./text-format";
import { releaseTexts, settleWriting } from "./free-text";
import { WordFormatting } from "./chrome/words-panel";
import { UndoNotice } from "./chrome/undo-notice";
import { placeCaret, type Point } from "./text-caret";
import { installDrawingGuard } from "./drawing-guard";
import { installPageZoomGuard } from "./page-zoom";
import { installEngineToasts } from "./engine-toasts";
import { OutlinePanel, type LeftTab } from "./chrome/outline-panel";
import { addFrame, clearSlideOrder, moveSlide, skipSlide, type FrameSize } from "./frame-actions";
import { isFrame } from "./frames";
import { installEffects } from "./draw-effects";
import { fxOf, withFx } from "./effects";
import { setFinish, type Finish } from "./finish-switch";
import { clearLeftovers, setFx, type FxChange } from "./fx-actions";
import { replaceImage } from "./replace-image";
import { Presenter } from "./chrome/present";
import { nameOf, TOOLS, type Tool } from "./chrome/tools";
import { uploadThumbnail, type SceneSnapshot } from "./thumbnail";
import { ShareDialog } from "./share-dialog";
import { HistoryPanel } from "./history-panel";
import { connectEngine, type Engine } from "./engine";
import { commit, followFitted, moveTo, moveUnits, rotateTo, sizeTo, unitsOf } from "./geometry";
import { setOpacity, setCorners, setRadius, setSpacing, setText, setTypeface, type Spacing } from "./finish";
import { applyLook, copiedLook, copyLook, loadFace, lookOf, putLook, restOf, styleToSave, type Look } from "./look";
import { createPen, penFor } from "./new-styles";
import { assetsOf, openAssets, putAsset } from "./assets";
import { saveComponent, saveTemplate, takeLatest, TooLarge, unlink, updateComponent, linkedUse } from "./components";
import { boardPalette, boardPaper, DEFAULT_PALETTE, PALETTES, readPalette, recolour, swaps, type Palette } from "./palette";
import { PaletteDialog } from "./chrome/palette-dialog";
import { StyleRoller } from "./chrome/style-roller";
import { PromptDialog } from "@/ui/prompt-dialog";
import { spaceOut, tidyUp, type Axis } from "./arrange";
import { GapMarks } from "./chrome/spacing-controls";
import { chosenIds, createViewStore, penFrom, penToAppState, readUi, readView, type EditorUi, type Pen } from "./editor-ui";
import { ToolTray } from "./chrome/tool-tray";
import { dockLayout } from "./toolbar";
import { BACKGROUNDS, PropertiesPanel, StyleBar } from "./chrome/style-bar";
import { LibraryPanel, type LibraryTab } from "./chrome/library-panel";
import { BoardActions, BoardChip, Instrument, RestoreTab, ViewControls } from "./chrome/corners";
import { ContextMenu, takeContextMenu, type MenuState } from "./chrome/context-menu";
import { CommandPalette, type Command, type CommandGroup } from "./chrome/command-palette";
import { FindBar } from "./chrome/find-bar";
import { useLayout } from "./layout";
import { keepHome, openHome, pushHome } from "./home-view";
import { startView, type CanvasView } from "./start-view";
import { isHiddenLayer } from "./hidden";
import { ExportDialog } from "./chrome/export-dialog";
import { SaveNotice, useSaveNotice } from "./save-notice";
import { PageSwitch } from "@/features/pages/page-navigator";
import { usePages } from "@/features/pages/pages-context";
import { ShortcutsDialog } from "./chrome/shortcuts-dialog";
import { ACTIONS, type ActionName } from "./chrome/actions";

export type SceneRole = "owner" | "editor" | "viewer";

interface Handles {
  api: ExcalidrawImperativeAPI | null;
  room: SceneRoom | null;
  pullHintAfterPush: boolean;
  setStatus: ((s: SyncStatus) => void) | null;
  /** Snap to grid on this board. The engine has no such setting, so it is saved beside the engine's. */
  snapToGrid: boolean;
  /** The Home View the board opened at, if you set one. */
  home: CanvasView | null;
  /** Opened with nothing to show yet: what the first pull brings decides where the board starts. */
  unplaced: boolean;
  /** The first pull is over, answered or not. */
  caughtUp: boolean;
  /** Pictures still on their way: a preview made now would lack them. */
  loading: number;
}

export interface BoardEditorProps {
  /** The page shown: a board is its own first page, so this is the board's id on that page. */
  sceneId: string;
  boardId: string;
  role: SceneRole;
  /** Scene exists only locally so far (created offline or just now). */
  isNew: boolean;
  initialName: string;
  folderId: string | null;
  remoteAppState?: Record<string, unknown> | null;
  /** Your Home View of this page on the server: null for none, undefined when it couldn't be asked. */
  remoteHome?: CanvasView | null;
  me: { userId: string; name: string; isGuest: boolean };
  onRename?(name: string): void;
  /** Shown inside a document (an embedded drawing): one way back instead of the board's path. */
  exit?: { label: string; run(): void };
}

/** The board's settings as they are now. The engine holds all but two of them. */
function pickAppState(appState: AppState, snapToGrid: boolean): BoardSettings {
  const ours: BoardSettings = { snapToGrid, palette: boardPalette.get() };
  return Object.fromEntries(BOARD_SETTINGS.map((k) => [k, k in ours ? ours[k] : (appState as unknown as Record<string, unknown>)[k]]));
}

/** Where the engine starts an empty board. */
const EMPTY_VIEW: CanvasView = { scrollX: 0, scrollY: 0, zoom: 1 };
const viewState = ({ scrollX, scrollY, zoom }: CanvasView) => ({ scrollX, scrollY, zoom: { value: zoom } });
/** The screen, less what the open outline covers (300px, and the gaps around it). */
const screenSize = (outline: boolean) => ({ width: window.innerWidth, height: window.innerHeight, left: outline ? 324 : 0 });

/** Where the board starts by itself: at the beginning of what can be seen on it. */
const startOf = (elements: readonly ExcalidrawElement[], screen: Parameters<typeof startView>[1]) =>
  startView(elements.filter((e) => !e.isDeleted && !isHiddenLayer(e)).map((e) => getCommonBounds([e])), screen);

// Every board opens with Drawlith's defaults (solid, medium, opaque). The style once carried
// across boards here made one dotted choice the "default" everywhere; forget what it stored.
if (typeof localStorage !== "undefined") localStorage.removeItem("drawlith:pen");
// The highlighter's settings, likewise: a choice there is for one stroke, never kept.
if (typeof localStorage !== "undefined") localStorage.removeItem("drawlith:highlighter");
installDarkCanvas();
installEffects();

/** What each of the engine's style actions changes. Words have their own. */
const LOOKS: Record<string, "strokeColor" | "backgroundColor" | "strokeWidth" | "strokeStyle" | "roughness" | "roundness"> = {
  changeStrokeColor: "strokeColor",
  changeBackgroundColor: "backgroundColor",
  changeStrokeWidth: "strokeWidth",
  changeStrokeStyle: "strokeStyle",
  changeSloppiness: "roughness",
  changeRoundness: "roundness",
};

type DialogName = null | "share" | "history" | "export" | "shortcuts" | "commands" | "find" | "replace" | "palette";

// Rich text blocks are ours; any other link keeps the engine's own allowlist.
const validateEmbeddable = (link: string) => (link === BLOCK_LINK ? true : undefined);

export default function BoardEditor(props: BoardEditorProps) {
  const { sceneId, role, isNew, me } = props;
  const pages = usePages();
  const onBoardPage = sceneId === props.boardId;
  const severalPages = (pages?.pages.filter((p) => !p.deletedAt && !p.embeddedIn).length ?? 0) > 1;
  // The chip names the board, wherever in it you are; pages live in other rows than the board.
  const folderId = onBoardPage ? props.folderId : (pages?.board?.folderId ?? null);
  const canEdit = role !== "viewer";
  // A guest's own new board lives on this device until they sign in (see adoptGuestDrafts).
  const guestDraft = me.isGuest && isNew;
  // Both are the server's, which a draft hasn't reached.
  const canShare = role === "owner" && !guestDraft;
  const hasVersions = canEdit && !guestDraft;
  const router = useRouter();
  const [theme, setTheme] = useTheme();
  const narrow = useMedia("(max-width: 899px)");
  const width = useViewportWidth();
  const [customizing, setCustomizing] = useState(false);
  const [status, setStatus] = useState<SyncStatus>({ kind: "loading" });
  const saveNotice = useSaveNotice(status);
  const [peers, setPeers] = useState<Peer[]>([]);
  const givenName = onBoardPage ? props.initialName : (pages?.board?.name ?? "");
  const [name, setName] = useState(givenName);
  // The board may open from this device's copy; the server then says what it is called by now.
  const [nameWas, setNameWas] = useState(givenName);
  if (nameWas !== givenName) {
    setNameWas(givenName);
    setName(givenName);
  }
  const [dialog, setDialog] = useState<DialogName>(null);
  const [sessionId] = useState(() => crypto.randomUUID());
  const collaborators = useRef(new Map<SocketId, Collaborator>());
  const stage = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [engineFailed, setEngineFailed] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [ui, setUi] = useState<EditorUi | null>(null);
  const uiKey = useRef("");
  /** The style the next shape gets. Only the "Next shape" controls change it (see onChange). */
  const [pen] = useState(createPen);
  /** Set while a "Next shape" control is applying its choice: the only time the pen may change. */
  const penWrite = useRef(false);
  /** The tool at the change before, and the text given its style as it was started. */
  const inHand = useRef("selection");
  const styled = useRef<string | null>(null);
  /** The element being made (drawn, clicked point by point, or typed), until it is finished. */
  const making = useRef<string | null>(null);
  const [menu, setMenu] = useState<MenuState>(null);
  /** The style being given to other shapes by clicking them, and the one being named to save. */
  const [roller, setRoller] = useState<Look | null>(null);
  const [naming, setNaming] = useState<Look | null>(null);
  /** Naming a new template: the whole board, or what is selected. */
  const [templating, setTemplating] = useState<"board" | "selection" | null>(null);
  /** The gaps drawn on the board while their number is being changed. */
  const [gapAxis, setGapAxis] = useState<Axis | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryTab, setLibraryTab] = useState<LibraryTab>("yours");
  const { layout, setOutline: setOutlineOpen, setPanel, togglePanel, toggleTray, setTray, toggleBoard, toggleTop, toggleView, toggleZen, setZen } = useLayout();
  const outlineOpen = layout.outline;
  // Phones have a small top bar of their own.
  const topFolded = !layout.top && !narrow;
  /** While the board is being named its bar is whole, then goes back to how it was. */
  const [namingBoard, setNamingBoard] = useState(false);
  const boardFolded = !layout.board && !narrow && !namingBoard;
  /** Whether this page has a Home View of yours: only then can it be reset. */
  const [hasHome, setHasHome] = useState(false);
  const outlineCovers = outlineOpen && !layout.zen && !narrow;
  const [leftTab, setTab] = useState<LeftTab>(() => (typeof window !== "undefined" && localStorage.getItem("drawlith:left-tab") === "layers" ? "layers" : "outline"));
  const setLeftTab = useCallback((t: LeftTab) => {
    localStorage.setItem("drawlith:left-tab", t);
    setTab(t);
  }, []);
  const zen = layout.zen;
  const [findQuery, setFindQuery] = useState("");
  // F2 and the menus' Rename start renaming the board's name in its chip.
  const [renameRequest, setRenameRequest] = useState(0);
  // A board you just made starts with its name selected, ready to type over (Escape keeps "Untitled").
  const namedNew = useRef(false);
  const zenRef = useRef(zen);
  useEffect(() => {
    zenRef.current = zen;
  }, [zen]);
  const [presenting, setPresenting] = useState(false);
  // The note whose group was entered last; double-clicking a note goes straight to its text.
  const noteEdit = useRef<string | null>(null);
  // Containers (notes, text boxes): resizing one resizes its sheet alone, so its texts rewrap instead
  // of scaling; Escape after writing in one goes back to the container; texts written into one get
  // a readable ink once.
  const boxResize = useRef<{ id: string; group: string; parts: Map<string, ExcalidrawElement> } | null>(null);
  const boxResizing = useRef<string | null>(null);
  const escapeTo = useRef<{ id: string; until: number } | null>(null);
  const inked = useRef(new Set<string>());
  // A text being added to a container through Add text: the group it joins.
  const adding = useRef<{ groupIds: string[]; until: number } | null>(null);
  const editContainer = useCallback((id: string) => engineRef.current?.editText(id), []);
  // When and where the board was last double-clicked: entering a group then means "write here" (see onChange).
  const doubleClicked = useRef({ time: 0, x: 0, y: 0 });
  // Where the board was last pressed. Controls that open on selecting something must not open there:
  // they would take the second click of a double-click, and cover the text it is meant to edit.
  const pressed = useRef<Point | null>(null);
  const [panelAside, setPanelAside] = useState(false);
  const [view] = useState(createViewStore);
  const [libraryItems, setLibraryItems] = useState<LibraryItems>([]);
  const [folderName, setFolderName] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);

  // Created once per mounted board (the editor is keyed by scene id). Callbacks read refs lazily.
  const [board] = useState(() => {
    const files = new SceneFiles(sceneId, canEdit, me.userId);
    /** Live handles filled in after mount (editor API, realtime room). Read only inside callbacks. */
    const h: Handles = { api: null, room: null, pullHintAfterPush: false, setStatus: null, snapToGrid: false, home: null, unplaced: false, caughtUp: false, loading: 0 };

    /** Make sure every image element has its file loaded. */
    const loadMissingFiles = async (elements: readonly { type: string; fileId?: unknown; isDeleted?: boolean }[]) => {
      const api = h.api;
      if (!api) return;
      const have = api.getFiles();
      const missing = elements
        .filter((e) => e.type === "image" && typeof e.fileId === "string" && !e.isDeleted && !have[e.fileId])
        .map((e) => e.fileId as string);
      if (!missing.length) return;
      h.loading++;
      try {
        const loaded = await files.load(missing);
        if (loaded.length) api.addFiles(loaded);
      } finally {
        h.loading--;
      }
    };

    /** Puts settings on the open board: someone else's, a restored version's or a file's. */
    const applySettings = ({ palette, snapToGrid: snaps, ...engines }: BoardSettings) => {
      if (palette !== undefined) boardPalette.set(readPalette(palette));
      if (snaps !== undefined) setSnapToGrid((h.snapToGrid = snaps === true));
      h.api?.updateScene({ appState: engines as never, captureUpdate: CaptureUpdateAction.NEVER });
    };

    const applyRemote = (remote: SyncElement[]) => {
      const api = h.api;
      if (!api) return;
      const restored = restoreInPlace(remote, (els) => restoreElements(els as never, null) as never) as unknown as RemoteExcalidrawElement[];
      // Deterministic order for equal fractional indices: every client repairs ties identically,
      // so concurrent inserts converge instead of re-indexing each other back and forth.
      const merged = [...reconcileElements(api.getSceneElementsIncludingDeleted(), restored, api.getAppState())].sort(
        byIndex as never,
      );
      // The first time on this device the content comes now, not with the board: start at it, unless
      // you have drawn something or moved already. Later changes never move the board.
      const now = readView(api.getAppState());
      const opened = h.home ?? EMPTY_VIEW;
      const placing = h.unplaced && !api.getSceneElements().length && now.scrollX === opened.scrollX && now.scrollY === opened.scrollY && now.zoom === opened.zoom;
      const start = placing ? startOf(merged, screenSize(outlineCovers)) : null;
      if (start) h.unplaced = false;
      api.updateScene({
        elements: merged,
        ...(start ? { appState: viewState(h.home ?? start) as never } : {}),
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      // A link to one element: the engine looked for it before it was here, and said it wasn't found.
      if (start && !props.exit && new URLSearchParams(location.search).has("element")) {
        api.setToast(null);
        api.scrollToContent(location.href, { animate: false });
      }
      void loadMissingFiles(restored);
    };

    const sync = new SceneSync({
      sceneId,
      store: sceneStoreOf(me.userId),
      transport: supabaseTransport(me.userId),
      readOnly: !canEdit,
      localOnly: guestDraft,
      onRemote: applyRemote,
      onSettings: applySettings,
      onStatus: (s) => h.setStatus?.(s),
      onLocalChange: (delta) => {
        if (h.room && !h.room.sendElements(delta)) h.pullHintAfterPush = true;
      },
      onPushed: (settings) => {
        if (h.pullHintAfterPush || settings) {
          h.pullHintAfterPush = false;
          h.room?.sendPullHint();
        }
        void files.upload().catch(() => {});
        // A Home set before the board reached the server.
        if (!me.isGuest) void pushHome(sceneId).catch(() => {});
      },
    });

    const library: Promise<LibraryItems> = me.isGuest ? Promise.resolve([]) : loadLibrary();

    // Initial data comes from IndexedDB first, so the board opens instantly and offline.
    const initialData: Promise<ExcalidrawInitialDataState> = (async () => {
      const local = await sync.open({ name: props.initialName, folderId: props.folderId, createdRemotely: !isNew, settings: savedSettings(props.remoteAppState) });
      const elements = restoreElements(local.elements as never, null);
      const imageIds = elements.flatMap((e) => (e.type === "image" && e.fileId && !e.isDeleted ? [e.fileId] : []));
      // Pictures this device doesn't have come after the board is up.
      const [loadedFiles, home] = await Promise.all([files.load(imageIds, { deviceOnly: true }), openHome(sceneId, props.remoteHome)]);
      h.home = home;
      const start = startOf(elements, screenSize(outlineCovers));
      h.unplaced = !start;
      // Your preferences start every board; what a board saved (its background, its grid) is kept.
      // "Apply to all boards" puts the grid preference on each board once, the next time it opens.
      const prefs = readPreferences();
      const applied = Number(localStorage.getItem(`drawlith:grid-applied:${sceneId}`) ?? 0);
      const forceGrid = !!prefs.gridAppliedAt && prefs.gridAppliedAt > applied;
      if (forceGrid) localStorage.setItem(`drawlith:grid-applied:${sceneId}`, String(Date.now()));
      const gridPrefs = { gridModeEnabled: prefs.grid, gridSize: prefs.gridSize };
      const saved: Record<string, unknown> = { ...local.appState };
      boardPalette.set(readPalette(saved.palette));
      delete saved.palette;
      // A board saved before Snap to grid had its own switch opens with it off.
      h.snapToGrid = forceGrid || !("gridModeEnabled" in saved) ? prefs.snapToGrid : saved.snapToGrid === true;
      return {
        elements,
        appState: {
          viewBackgroundColor: prefs.background,
          ...gridPrefs,
          objectsSnapModeEnabled: prefs.snapToObjects,
          ...penToAppState(penFor(prefs, "text")),
          ...saved,
          ...(forceGrid ? gridPrefs : {}),
          ...viewState(h.home ?? start ?? EMPTY_VIEW),
        } as never,
        files: loadedFiles as never,
        libraryItems: await library,
      };
    })();

    return { files, sync, initialData, h, library, applySettings, loadMissingFiles };
  });
  const { sync: boardSync, files: boardFiles, h, initialData, library, applySettings, loadMissingFiles } = board;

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
      setHasHome(!!h.home);
      void loadMissingFiles(sync.current.elements as never).catch(() => {});
      /** What this device has is as new as it gets, so it may be tidied (see free-text.ts). */
      const caughtUp = () => {
        h.caughtUp = true;
        h.api?.updateScene({ appState: {} as never });
      };
      if (guestDraft) return caughtUp();
      await sync.flush();
      if (await sync.pull()) h.unplaced = false;
      caughtUp();
      if (!me.isGuest) void pushHome(sceneId).catch(() => {});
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
      if (!me.isGuest) void pushHome(sceneId).catch(() => {});
    };
    const stopRecovery = guestDraft
      ? undefined
      : onRecovery(() => {
          void sync.recover();
          void boardFiles.upload().catch(() => {});
        });
    const hide = () => {
      if (document.visibilityState === "hidden") {
        h.room?.flush();
        void sync.persist();
        void sync.flush();
      }
    };
    const pagehide = () => {
      h.room?.flush();
      void sync.persist();
    };
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", pagehide);
    return () => {
      disposed = true;
      stopRecovery?.();
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", pagehide);
      h.room = null;
      void room?.leave();
      h.setStatus = null;
      // On the device first: after an error the page may be reloaded before the server answers.
      void sync.persist().catch(() => {}).then(() => sync.flush()).finally(() => sync.pause());
    };
  }, [boardSync, boardFiles, h, initialData, loadMissingFiles, sceneId, sessionId, canEdit, isNew, guestDraft, me.userId, me.name, me.isGuest]);

  const downloadCopy = () => {
    const api = h.api;
    if (!api) return;
    download(boardFile(api, fileElements(api.getSceneElementsIncludingDeleted()), pickAppState(api.getAppState(), h.snapToGrid)), `${name || "board"}.excalidraw`);
  };

  // Thumbnail: regenerate a few seconds after the board settles into "synced".
  useEffect(() => {
    if (!canEdit || status.kind !== "synced") return;
    const t = setInterval(() => {
      const api = h.api;
      // Not from a copy the server may have newer things for, nor one without its pictures.
      if (!api || !h.caughtUp || h.loading) return;
      clearInterval(t);
      void uploadThumbnail(sceneId, { elements: api.getSceneElements(), appState: api.getAppState(), files: api.getFiles() }).catch(() => {});
    }, 4000);
    return () => clearInterval(t);
  }, [status, canEdit, sceneId, h]);
  // And when you leave the board, so the home page shows what you just drew.
  useEffect(() => {
    if (!canEdit || guestDraft) return;
    return () => {
      if (lastScene.current && h.caughtUp && !h.loading) void uploadThumbnail(sceneId, lastScene.current).catch(() => {});
    };
  }, [canEdit, guestDraft, sceneId, h]);
  // The library panel shows the same items the engine was given.
  useEffect(() => {
    void (async () => {
      setLibraryItems(await library);
      if (me.isGuest) return;
      await initialData;
      const fresh = await refreshLibrary();
      // The engine hands them on to the panel.
      if (fresh) await h.api?.updateLibrary({ libraryItems: fresh, merge: false });
    })().catch(() => {});
  }, [library, initialData, h, me.isGuest]);

  // Folder name for the location path, from the dashboard's offline copy.
  useEffect(() => {
    if (!folderId || me.isGuest) return;
    void kv.get<Workspace>("workspace").then((w) => setFolderName(w?.folders.find((f) => f.id === folderId)?.name ?? null));
  }, [folderId, me.isGuest]);

  const engineRef = useRef<Engine | null>(null);
  useEffect(() => void openAssets(me), [me]);
  const attach = useCallback(
    (api: ExcalidrawImperativeAPI) => {
      h.api = api;
      let tries = 0;
      const connect = () => {
        const el = stage.current;
        if (!el) return void setTimeout(connect, 30);
        connectEngine(api, el, () => h.snapToGrid).then(
          (e) => {
            engineRef.current = e;
            setEngine(e);
            setSnapToGrid(h.snapToGrid);
          },
          // Excalidraw ignores keys until the board has loaded (library, images), which can take
          // seconds on a slow connection, so keep trying for a minute before calling it broken.
          () => (++tries < 600 ? setTimeout(connect, 100) : setEngineFailed(true)),
        );
      };
      setTimeout(connect, 0);
    },
    [h],
  );

  const toggleSnapToGrid = useCallback(() => {
    h.snapToGrid = !h.snapToGrid;
    setSnapToGrid(h.snapToGrid);
    if (h.api) boardSync.localChange(h.api.getSceneElementsIncludingDeleted() as unknown as SyncElement[], pickAppState(h.api.getAppState(), h.snapToGrid));
  }, [h, boardSync]);

  // A library shape waiting to be drawn: the overlay takes the next drag (or click) on the board.
  const armed = useRef<string | null>(null);
  const [armedShape, setArmedShape] = useState<string | null>(null);
  const arm = useCallback((id: string) => {
    armed.current = id;
    setArmedShape(id);
  }, []);
  const disarm = useCallback(() => {
    if (!armed.current) return;
    armed.current = null;
    setArmedShape(null);
  }, []);

  // The highlighter borrows the engine's freehand and line tools, with its own style; the pen
  // you had comes back when you put it down.
  const [highlighterSettings, setHighlighterState] = useState<Highlighter>(DEFAULT_HIGHLIGHTER);
  const highlighter = useRef<{ on: boolean; settings: Highlighter; pen: Pen | null; stroke: ExcalidrawElement | null }>({
    on: false,
    settings: highlighterSettings,
    pen: null,
    stroke: null,
  });
  const enterHighlighter = useCallback((api: ExcalidrawImperativeAPI, settings: Highlighter) => {
    const marker = highlighter.current;
    if (!marker.on) marker.pen = penFrom(api.getAppState());
    marker.on = true;
    api.updateScene({ appState: highlighterAppState(settings) as never, captureUpdate: CaptureUpdateAction.NEVER });
    api.setActiveTool(settings.straight ? { type: "line", locked: true } : { type: "freedraw" });
  }, []);
  const leaveHighlighter = useCallback(() => {
    const marker = highlighter.current;
    if (!marker.on) return;
    marker.on = false;
    const api = h.api;
    if (api && marker.pen) api.updateScene({ appState: penToAppState(marker.pen) as never, captureUpdate: CaptureUpdateAction.NEVER });
    marker.pen = null;
  }, [h]);
  const setHighlighterSettings = useCallback(
    (settings: Highlighter) => {
      highlighter.current.settings = settings;
      setHighlighterState(settings);
      if (highlighter.current.on && h.api) enterHighlighter(h.api, settings);
    },
    [h, enterHighlighter],
  );
  // A "Next shape" choice belongs to the drawing tool it was made with: picking another drawing tool
  // drops it. Selection, hand, eraser and the like don't count, so a cancelled drawing (which hands
  // the board back to selection) can be retried with the same tool and still have it.
  const lastTool = useRef<string | null>(null);
  const toolPicked = useCallback(
    (tool: string) => {
      if (lastTool.current && lastTool.current !== tool) {
        if (JSON.stringify(highlighter.current.settings) !== JSON.stringify(DEFAULT_HIGHLIGHTER)) queueMicrotask(() => setHighlighterSettings(DEFAULT_HIGHLIGHTER));
      }
      lastTool.current = tool;
      pen.picked(tool);
    },
    [pen, setHighlighterSettings],
  );

  const shapePlaced = useCallback(() => {
    pen.made();
    h.api?.updateScene({ appState: {} as never, captureUpdate: CaptureUpdateAction.NEVER });
  }, [pen, h]);

  /** Selects a container as one thing: its group, or (without one) just it, as the engine would. */
  const selectWhole = (c: ExcalidrawElement, elements: readonly ExcalidrawElement[]) =>
    c.groupIds[0]
      ? { selectedElementIds: Object.fromEntries(partsOf(c, elements).map((e) => [e.id, true])), selectedGroupIds: { [c.groupIds[0]]: true }, editingGroupId: null }
      : { selectedElementIds: { [c.id]: true }, selectedGroupIds: {}, editingGroupId: null };

  /** Keeps notes and text boxes behaving as one thing that holds text (see containers.ts). */
  const containerChores = useCallback(
    (elements: readonly ExcalidrawElement[], appState: AppState) => {
      const api = h.api;
      if (!api) return;
      const selected = elements.filter((e) => appState.selectedElementIds[e.id] && !e.isDeleted);
      // Resizing a whole container: put its texts back as they were and hand the resize to its sheet.
      if (appState.isResizing) {
        const snap = boxResize.current;
        if (snap && !boxResizing.current && selected.length > 1) {
          boxResizing.current = snap.id;
          const keys = ["x", "y", "width", "height", "fontSize", "text", "points"] as const;
          api.updateScene({
            elements: api.getSceneElementsIncludingDeleted().map((e) => {
              const was = e.id !== snap.id ? snap.parts.get(e.id) : undefined;
              return was ? newElementWith(e, Object.fromEntries(keys.filter((k) => k in was).map((k) => [k, (was as never)[k]])) as never) : e;
            }),
            appState: { selectedElementIds: { [snap.id]: true }, selectedGroupIds: {}, editingGroupId: snap.group } as never,
            captureUpdate: CaptureUpdateAction.EVENTUALLY,
          });
        }
        return;
      }
      if (boxResizing.current) {
        const c = elements.find((e) => e.id === boxResizing.current);
        boxResizing.current = null;
        if (c && !c.isDeleted) {
          // Its further texts wrap to the new width; the whole container is selected again.
          const rewrapped = isNote(c)
            ? membersOf(c, elements).flatMap((m) => {
                const w = Math.max(40, c.x + c.width - PAD - m.x);
                return !m.autoResize && Math.abs(m.width - w) > 0.5 ? [newElementWith(m, rewrap(m, w) as never)] : [];
              })
            : [];
          const swap = new Map(rewrapped.map((e) => [e.id, e]));
          api.updateScene({
            elements: rewrapped.length ? api.getSceneElementsIncludingDeleted().map((e) => swap.get(e.id) ?? e) : undefined,
            appState: selectWhole(c, elements) as never,
            captureUpdate: CaptureUpdateAction.EVENTUALLY,
          });
          return;
        }
      }
      const box = selectedContainer(selected, elements);
      boxResize.current = box && box.groupIds[0] && selected.length > 1 ? { id: box.id, group: box.groupIds[0], parts: new Map(selected.map((e) => [e.id, e])) } : null;

      // Escape after writing in a container selects the container. The engine selects the sheet as it
      // closes its editor, possibly after this change, so the choice is held for a moment.
      const edited = appState.editingTextElement;
      const back = escapeTo.current;
      if (!edited && back) {
        const c = elements.find((e) => e.id === back.id);
        if (!c || c.isDeleted || Date.now() > back.until) escapeTo.current = null;
        else {
          const want = selectWhole(c, elements);
          const same = Object.keys(want.selectedElementIds).length === selected.length && selected.every((e) => want.selectedElementIds[e.id]);
          if (!same) queueMicrotask(() => api.updateScene({ appState: want as never, captureUpdate: CaptureUpdateAction.NEVER }));
        }
      }
      // A text written into a container: readable on its paper and, in a note, wrapped to it.
      if (edited && !(edited as { containerId?: string | null }).containerId && !inked.current.has(edited.id)) {
        inked.current.add(edited.id);
        let t = elements.find((e) => e.id === edited.id);
        // Started by Add text: it belongs to that container.
        const add = adding.current;
        adding.current = null;
        if (t && add && Date.now() < add.until && t.groupIds[0] !== add.groupIds[0]) {
          const g = add.groupIds;
          t = newElementWith(t, { groupIds: g });
          api.updateScene({ elements: api.getSceneElementsIncludingDeleted().map((e) => (e.id === t!.id ? t! : e)), captureUpdate: CaptureUpdateAction.EVENTUALLY });
        }
        const c = t && containerOf(t, api.getSceneElements());
        if (t && t.type === "text" && c) {
          const change: Record<string, unknown> = {};
          const ink = inkFor(c.backgroundColor, c.fillStyle);
          if (t.strokeColor.toLowerCase() === BOARD_INK && ink !== BOARD_INK) change.strokeColor = ink;
          if (isNote(c) && t.autoResize) Object.assign(change, { autoResize: false, width: Math.max(40, c.x + c.width - PAD - t.x) });
          if (Object.keys(change).length)
            api.updateScene({ elements: api.getSceneElementsIncludingDeleted().map((e) => (e.id === t!.id ? newElementWith(e, change as never) : e)), captureUpdate: CaptureUpdateAction.EVENTUALLY });
        }
      }
    },
    [h],
  );

  // The board as last seen, for the preview rendered when you leave.
  const lastScene = useRef<SceneSnapshot | null>(null);
  const fitQueued = useRef(false);
  const onChange = useCallback(
    (elements: readonly OrderedExcalidrawElement[], appState: AppState, files: BinaryFiles) => {
      // A highlight stroke is tagged before the change is stored, and once more as it is finished.
      const marker0 = highlighter.current;
      if (marker0.on && appState.newElement) tagStroke((marker0.stroke = appState.newElement));
      else if (marker0.stroke) {
        tagStroke(marker0.stroke);
        marker0.stroke = null;
      }
      boardSync.localChange(elements as unknown as SyncElement[], pickAppState(appState, h.snapToGrid));
      if (!appState.isLoading) lastScene.current = { elements, appState, files };
      if (canEdit) void boardFiles.remember(files);
      if (appState.isLoading) return;
      view.set(readView(appState));
      // The text editor shows default ink as the board will draw it (see dark-canvas.ts).
      const writing = appState.editingTextElement && (elements.find((e) => e.id === appState.editingTextElement!.id) ?? appState.editingTextElement);
      const lightBoard = boardIsLight(appState.viewBackgroundColor, appState.theme === "dark");
      boardPaper.set(lightBoard);
      const swaps = appState.theme === "dark" || !lightBoard;
      stage.current?.classList.toggle("light-ink", !!writing && swaps && !inkStaysDark(writing, new Map(elements.map((e) => [e.id, e])), lightBoard));
      const group = appState.editingGroupId;
      if (!group) noteEdit.current = null;
      else if (group !== noteEdit.current && !appState.editingTextElement && Date.now() - doubleClicked.current.time < 600) {
        // Double-clicking a note, text box or library shape starts writing on it: on the text you
        // double-clicked, if it is one of the container's further texts, else on its own text.
        // In a group you made, it is the thing you double-clicked: a labelled shape, a rich block, or
        // a whole note (a group of its own inside yours). Anything else only enters the group.
        const hit = elements.filter((e) => appState.selectedElementIds[e.id]);
        const holderId = (hit[0] as { containerId?: string | null } | undefined)?.containerId;
        const one = hit.length !== 1 ? undefined : holderId ? elements.find((e) => e.id === holderId) : hit[0];
        const writable = (e: ExcalidrawElement) => isContainer(e) || isShapeLabel(e);
        const sheet =
          (one && (one.type === "text" || one.boundElements?.some((b) => b.type === "text")) ? one : undefined) ??
          hit.find(writable) ??
          elements.find((e) => !e.isDeleted && e.groupIds[0] === group && writable(e));
        if (one && isRichBlock(one) && h.api) {
          noteEdit.current = group;
          activateRichBlock(h.api, one.id);
        } else if (sheet) {
          noteEdit.current = sheet.groupIds[0] ?? group;
          engineRef.current?.editText(sheet.id, doubleClicked.current);
        }
        // Once per double-click: the engine may report this group again before the editor opens.
        doubleClicked.current = { ...doubleClicked.current, time: 0 };
      }
      // Shapes that fit their text follow it as you type; merged into the same undo step. The fit is
      // worked out from the board as it is when applied, never from this (possibly older) snapshot,
      // so it can't overwrite an edit the engine made in between (e.g. finishing text editing).
      if (canEdit && !fitQueued.current) {
        fitQueued.current = true;
        requestAnimationFrame(() => {
          fitQueued.current = false;
          const api = h.api;
          if (!api) return;
          const put = (changed: readonly ExcalidrawElement[], captureUpdate: (typeof CaptureUpdateAction)[keyof typeof CaptureUpdateAction]) => {
            const swap = new Map(changed.map((e) => [e.id, e]));
            api.updateScene({ elements: api.getSceneElementsIncludingDeleted().map((e) => swap.get(e.id) ?? e), captureUpdate });
          };
          // Texts and shapes are apart unless joined on purpose (see free-text.ts). Not something to undo.
          const editing = api.getAppState().editingTextElement?.id;
          const released = h.caughtUp && releaseTexts(api.getSceneElementsIncludingDeleted(), editing);
          if (released) put(released, CaptureUpdateAction.NEVER);
          const settled = settleWriting(api.getSceneElements(), editing);
          if (settled) put([settled], CaptureUpdateAction.EVENTUALLY);
          const now = api.getSceneElementsIncludingDeleted();
          const fitted = fitScene(now, api.getAppState());
          if (!fitted) return;
          put(fitted, CaptureUpdateAction.EVENTUALLY);
          if (engineRef.current) followFitted(engineRef.current, fitted);
        });
      }
      if (canEdit) containerChores(elements, appState);
      if (armed.current && appState.activeTool.type !== "selection") disarm();
      const marker = highlighter.current;
      if (marker.on) {
        if (appState.activeTool.type !== "freedraw" && appState.activeTool.type !== "line") leaveHighlighter();
      }
      const tool = marker.on ? "highlighter" : armed.current ? `shape:${armed.current}` : appState.activeTool.type;
      if (marker.on || armed.current || isDrawingTool(tool)) toolPicked(tool);
      // New shapes start from the pen, and only the "Next shape" controls (runStyle with nothing
      // selected) may change it. Every other way the engine has of writing it — styling a selection,
      // its hidden eyedropper, pressing A again to cycle the arrow path, font-size keys while typing,
      // anything added later — is put back, so restyling one shape never restyles the next.
      // A "Next shape" choice is for one element: once one is made (and kept, not cancelled or left
      // empty), the next starts from the defaults again. A new text is one with nothing typed yet.
      const typing = appState.editingTextElement;
      const inMaking = appState.newElement?.id ?? appState.multiElement?.id ?? (typing && (typing.id === making.current || ("text" in typing && !typing.text)) ? typing.id : null);
      const before = inHand.current;
      inHand.current = tool;
      const started = typing && typing.id === inMaking && typing.id !== styled.current ? elements.find((e) => e.id === typing.id && !e.isDeleted) : undefined;
      if (started?.type === "text") {
        styled.current = started.id;
        // The rest of a text style picked for it goes on now, so that it is in the text's own undo step.
        // The engine puts the tool away as the text starts.
        const look = before === "text" || tool === "text" ? pen.look() : undefined;
        const rest = look && restOf(look, started);
        if (rest && engineRef.current) putLook(engineRef.current, new Set([started.id]), rest, false);
      }
      if (inMaking) making.current = inMaking;
      else if (making.current) {
        const id = making.current;
        making.current = null;
        if (elements.some((e) => e.id === id && !e.isDeleted)) {
          if (marker.on) {
            if (JSON.stringify(marker.settings) !== JSON.stringify(DEFAULT_HIGHLIGHTER)) queueMicrotask(() => setHighlighterSettings(DEFAULT_HIGHLIGHTER));
          } else pen.made();
        }
      }
      if (!marker.on) {
        const now = penFrom(appState);
        const same = (p: Pen) => JSON.stringify(p) === JSON.stringify(now);
        if (penWrite.current && !same(pen.with(readPreferences(), tool))) pen.choose(tool, now);
        const wanted = pen.with(readPreferences(), tool);
        if (!same(wanted)) {
          const kept = penToAppState(wanted);
          h.api?.updateScene({ appState: kept as never, captureUpdate: CaptureUpdateAction.NEVER });
          appState = { ...appState, ...kept } as AppState;
        }
      }
      const next = readUi(elements, appState);
      if (armed.current) {
        next.tool = `shape:${armed.current}`;
        next.key += `|${next.tool}`;
      }
      if (marker.on) {
        next.tool = "highlighter";
        next.locked = false; // straight strokes keep the line tool locked; that is the highlighter's own doing
        next.key += "|highlighter";
      }
      if (next.key !== uiKey.current) {
        uiKey.current = next.key;
        setUi(next);
      }
      const opened = appState.contextMenu;
      if (opened && engineRef.current) {
        const e = engineRef.current;
        queueMicrotask(() => setMenu(takeContextMenu(e, opened)));
      }
    },
    [canEdit, boardSync, boardFiles, view, h, leaveHighlighter, disarm, containerChores, setHighlighterSettings, toolPicked, pen],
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
      if (onBoardPage) boardSync.rename(clean);
      props.onRename?.(clean);
    },
    [props, boardSync, onBoardPage],
  );

  /** An action of the engine's own. Drawlith's (`drawlith:…`) are runStyle's, and don't compile here. */
  const run = useCallback(<A extends string>(action: A extends `drawlith:${string}` ? never : A, value?: unknown) => void engine?.run(action, value), [engine]);
  /**
   * Styling a selection changes only that selection. Excalidraw would also make it the style of
   * every shape drawn next; we put the next-shape style back. With nothing selected, a choice is
   * meant for the next shape, so it stays.
   */
  const runStyle = useCallback(
    (action: string, value?: unknown, done = true) => {
      if (!engine) return;
      const api = engine.api;
      const sel = () => {
        const ids = chosenIds(api.getAppState());
        return api.getSceneElements().filter((e) => ids[e.id]);
      };
      // Nothing selected and no text being typed: the choice is for the next shape. The engine commits
      // the change before the next task, so the window closes then.
      const st0 = api.getAppState();
      const forPen = !Object.keys(st0.selectedElementIds).length && !st0.editingTextElement;
      const byId = new Map(api.getSceneElements().map((e) => [e.id, e]));
      const caps = capsOf(sel(), byId, st0.editingGroupId);
      // However it was asked for, a change is only made to what can take it (see capabilities.ts).
      if (sel().length && !permits(caps, action, value)) return;
      const writePen = () => {
        penWrite.current = true;
        setTimeout(() => (penWrite.current = false));
      };
      /** One of the engine's own actions, leaving the next shape's style as it was. */
      const native = (action: string, value: unknown) => {
        const keep = forPen ? null : penToAppState(penFrom(st0));
        if (forPen) writePen();
        // The engine styles everything selected: words in a shape or a box have controls of their own, and
        // the parts that hold a thing together have no style.
        const key = LOOKS[action];
        const was = new Map<string, unknown>();
        if (key && !forPen)
          for (const e of sel()) {
            const t = labelOf(e, byId);
            for (const x of t ? [e, t] : [e]) if (!caps.reach.has(x.id)) was.set(x.id, x[key]);
          }
        engine.run(action, value);
        if (was.size)
          api.updateScene({
            elements: api.getSceneElementsIncludingDeleted().map((e) => (was.has(e.id) && e[key] !== was.get(e.id) ? newElementWith(e, { [key]: was.get(e.id) }) : e)),
            captureUpdate: CaptureUpdateAction.EVENTUALLY,
          });
        if (keep) engine.api.updateScene({ appState: keep as never });
        hideBoxes();
      };
      // A shape's text box stays invisible whatever colour the shape takes.
      const hideBoxes = () => {
        const boxes = keepBoxesHidden(engine.api.getSceneElementsIncludingDeleted());
        if (boxes) engine.api.updateScene({ elements: boxes, captureUpdate: CaptureUpdateAction.EVENTUALLY });
      };
      const apply = (changed: ExcalidrawElement[], capture: (typeof CaptureUpdateAction)[keyof typeof CaptureUpdateAction] = CaptureUpdateAction.IMMEDIATELY) => {
        if (!changed.length) return;
        const swap = new Map(changed.map((e) => [e.id, e]));
        api.updateScene({ elements: api.getSceneElementsIncludingDeleted().map((e) => swap.get(e.id) ?? e), captureUpdate: capture });
      };
      if (action === "drawlith:move") {
        const { axis, value: to, done } = value as { axis: "x" | "y"; value: number; done: boolean };
        return moveTo(engine, axis, to, done);
      }
      if (action === "drawlith:size") {
        const { side, value: to, ratio, done } = value as { side: "w" | "h"; value: number; ratio: boolean; done: boolean };
        return sizeTo(engine, side, to, ratio && caps.can("ratio"), done);
      }
      if (action === "drawlith:addFrame") {
        const { size, after } = value as { size: FrameSize; after?: string };
        const from = after ? api.getSceneElements().find((e) => e.id === after) : undefined;
        return addFrame(engine, size, from && isFrame(from) ? from : undefined);
      }
      if (action === "drawlith:replaceImage") return replaceInput.current?.click();
      if (action === "drawlith:slide") return moveSlide(engine, (value as { id: string }).id, (value as { by: number }).by);
      if (action === "drawlith:skipSlide") return skipSlide(engine, (value as { id: string }).id, (value as { skip: boolean }).skip);
      if (action === "drawlith:slideOrder") return clearSlideOrder(engine);
      if (action === "drawlith:finish") {
        const chosen = sel();
        return void setFinish(engine, chosen.length ? chosen : api.getSceneElements(), value as Finish);
      }
      if (action === "drawlith:fx") {
        const { change, done } = value as { change: FxChange; done: boolean };
        return setFx(engine, change, done);
      }
      if (action === "drawlith:clean") return clearLeftovers(engine, caps.els);
      if (action === "drawlith:component") {
        const use = linkedUse(sel(), api.getSceneElements());
        if (!use) return;
        const say = (message: string) => api.setToast({ message, duration: TOAST_MS.info, closable: true });
        if (value === "unlink") return unlink(engine, use);
        if (value === "latest") return void takeLatest(engine, use);
        return void updateComponent(engine, use).then(
          (n) => say(n ? `Component updated, with ${n} other${n === 1 ? "" : "s"} on this board.` : "Component updated."),
          () => say("That is too much for one component."),
        );
      }
      if (action === "drawlith:useStyle") {
        const look = value as Look;
        if (!forPen) return void applyLook(engine, new Set(sel().map((e) => e.id)), look);
        // For the next text.
        void loadFace(look);
        const { strokeColor, fontSize, fontFamily, textAlign } = look.text!;
        const now = penFrom(st0);
        const next = { ...now, fontSize, fontFamily, strokeColor, textAlign, opacity: look.opacity };
        pen.choose("text", next, look);
        return api.updateScene({ appState: penToAppState(next) as never, captureUpdate: CaptureUpdateAction.NEVER });
      }
      if (action === "drawlith:saveStyle") return setNaming(styleToSave(caps, api.getSceneElements()));
      if (action === "drawlith:roller") {
        const look = lookOf(sel(), api.getSceneElements());
        if (!look) return;
        copyLook(look);
        api.updateScene({ appState: { selectedElementIds: {}, selectedGroupIds: {}, editingGroupId: null } as never, captureUpdate: CaptureUpdateAction.NEVER });
        return setRoller(look);
      }
      if (action === "drawlith:showGaps") return setGapAxis(value as Axis | null);
      if (action === "drawlith:gap" || action === "drawlith:tidy") {
        const units = unitsOf(sel(), st0.editingGroupId);
        if (action === "drawlith:tidy") return moveUnits(engine, units, tidyUp(units));
        const { axis, value: gap, done } = value as { axis: Axis; value: number; done: boolean };
        return moveUnits(engine, units, spaceOut(units, axis, gap), done);
      }
      if (action === "drawlith:rotate") {
        const { value: to, done } = value as { value: number; done: boolean };
        return rotateTo(engine, to, done);
      }
      // Any size, spacing, radius or opacity for the selection; for the next shape, the engine's own setting.
      if (action === "drawlith:typeface") {
        const change = () => native("changeFontFamily", { currentItemFontFamily: value });
        return forPen ? change() : setTypeface(engine, value as number, change);
      }
      if (action === "drawlith:spacing") return setSpacing(engine, value as Spacing);
      if (action === "drawlith:corners") {
        const { value: to, done } = value as { value: [number, number, number, number]; done: boolean };
        return setCorners(engine, to, done);
      }
      if (action === "drawlith:lineHeight" || action === "drawlith:textSize" || action === "drawlith:radius" || action === "drawlith:opacity") {
        const { value: to, done } = value as { value: number; done: boolean };
        if (action === "drawlith:lineHeight") return setText(engine, () => ({ lineHeight: to }), done);
        if (action === "drawlith:radius") return setRadius(engine, to, done);
        const text = action === "drawlith:textSize";
        if (!forPen) return text ? setText(engine, () => ({ fontSize: to }), done) : setOpacity(engine, to, done);
        return native(text ? "changeFontSize" : "changeOpacity", to);
      }
      if (action === "drawlith:noteColor") {
        const { groups, color } = value as { groups: string[]; color: (typeof NOTE_COLORS)[number] };
        recolorNotes(api, groups, color);
        // Text that still has an automatic ink follows the paper: dark on light, light on dark.
        const now = api.getSceneElements();
        return apply(now.filter((e) => groups.includes(e.groupIds[0]) && isNote(e)).flatMap((c) => reink(c, now)), CaptureUpdateAction.EVENTUALLY);
      }
      if (action === "drawlith:textColor") {
        const texts = sel().flatMap((e) => (e.type === "text" ? [e] : isContainer(e) || e.boundElements?.length ? [labelOf(e, byId)].filter((t) => !!t) : []));
        return commit(engine, done, [...new Map(texts.map((t) => [t!.id, newElementWith(t!, { strokeColor: value as string })])).values()]);
      }
      if (action === "drawlith:border") {
        const { color, width } = value as { color?: string; width?: number };
        return commit(engine, done, sel().filter(isContainer).map((c) => newElementWith(c, { ...(color ? { strokeColor: color } : {}), ...(width ? { strokeWidth: width } : {}) })));
      }
      if (action === "drawlith:editText") {
        const c = selectedContainer(sel(), api.getSceneElements());
        return c && editContainer(c.id);
      }
      if (action === "drawlith:addText") {
        const els = api.getSceneElements();
        const c = selectedContainer(sel(), els);
        if (!c) return;
        // A text box without a group gets one, holding it and its own text, so further texts can join it.
        let group = c.groupIds[0];
        if (!group) {
          group = crypto.randomUUID();
          const g = group;
          apply(partsOf(c, els).map((e) => newElementWith(e, { groupIds: [g, ...e.groupIds] })));
        }
        const spot = nextTextSpot(c, api.getSceneElements(), PAD);
        escapeTo.current = null;
        adding.current = { groupIds: [group, ...(c.groupIds[0] ? c.groupIds.slice(1) : c.groupIds)], until: Date.now() + 2000 };
        return engine.addText(spot.x, spot.y, group);
      }
      if (action === "drawlith:highlightSize") {
        return api.updateScene({
          elements: resizeHighlights(api.getSceneElementsIncludingDeleted(), api.getAppState().selectedElementIds, value as HighlightSize),
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
      }
      if (action === "drawlith:highlighter") return setHighlighterSettings(value as Highlighter);
      if (action === "drawlith:sides") {
        const ids = api.getAppState().selectedElementIds;
        return api.updateScene({
          elements: api.getSceneElementsIncludingDeleted().map((e) => (ids[e.id] ? withSides(e, value as number) : e)),
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
      }
      if (action === "drawlith:fill") {
        const { change, fallback } = value as { change: FillChange; fallback: string };
        const st = api.getAppState();
        const ids = st.selectedElementIds;
        if (!Object.keys(ids).length) {
          if (forPen) writePen();
          const next = changeFill({ backgroundColor: st.currentItemBackgroundColor, fillStyle: st.currentItemFillStyle }, change, fallback);
          return api.updateScene({ appState: { currentItemBackgroundColor: next.backgroundColor, currentItemFillStyle: next.fillStyle } as never, captureUpdate: CaptureUpdateAction.NEVER });
        }
        // Each shape keeps its own colour when only the mode changes.
        const filled = api.getSceneElements().filter((e) => ids[e.id] && has(e, "fill")).map((e) => newElementWith(e, { ...changeFill(e, change, fallback), ...(fxOf(e)?.gradient ? { customData: withFx(e, { gradient: undefined }) } : {}) } as never));
        commit(engine, done, filled);
        // A text box's texts keep reading on its new fill.
        const now = api.getSceneElements();
        return apply(now.filter((e) => ids[e.id] && isTextBox(e)).flatMap((c) => reink(c, now)), CaptureUpdateAction.EVENTUALLY);
      }
      if (action === "drawlith:fit") {
        // The mode and the size it leads to are one undo step.
        const ids = api.getAppState().selectedElementIds;
        const all = api.getSceneElementsIncludingDeleted();
        return commit(engine, true, all.filter((e) => ids[e.id] && !e.locked && canFit(e)).map((e) => withMode(e, value as FitMode, all, isNoteSheet(e) ? NOTE_FIT : undefined)));
      }
      if (!done && !forPen && action === "changeStrokeColor") {
        // The engine's own action makes every colour an undo step: until the last, only show it.
        const { currentItemStrokeColor: strokeColor } = value as { currentItemStrokeColor: string };
        commit(engine, done, api.getSceneElements().filter((e) => caps.reach.has(e.id) && e.type !== "image" && !isFrame(e)).map((e) => newElementWith(e, { strokeColor })));
        return hideBoxes();
      }
      native(action, value);
    },
    [engine, setHighlighterSettings, editContainer, pen],
  );
  const panelOn = layout.panel === "full" && !(panelAside && ui?.selected.length);
  const showPanel = useCallback(
    (on: boolean) => {
      setPanelAside(false);
      setPanel(on ? "full" : "compact");
    },
    [setPanel],
  );
  /** After a pointer click on Drawlith's chrome, keys go back to the canvas; keyboard users keep their place. */
  const refocus = useCallback((e?: PressEvent) => {
    // Back to the text being written, if there is one.
    if ((!e || e.pointerType !== "keyboard") && !focusWords()) engineRef.current?.focus();
  }, []);
  /** For a control that replaces itself with another: keyboard users land on that one. */
  const focusNext = (e: PressEvent, label: string) =>
    requestAnimationFrame(() => {
      const next = e.pointerType === "keyboard" || e.pointerType === "virtual" ? document.querySelector<HTMLElement>(`[aria-label="${label}"]`) : null;
      if (next) next.focus();
      else engineRef.current?.focus();
    });
  // A closed dialog leaves the keyboard nowhere: give it back to the board, unless something else took it.
  useEffect(() => {
    if (dialog) return;
    const t = setTimeout(() => (!document.activeElement || document.activeElement === document.body) && engineRef.current?.focus());
    return () => clearTimeout(t);
  }, [dialog]);
  const fileUrl = useCallback((id: string) => h.api?.getFiles()[id]?.dataURL as string | undefined, [h]);
  /** Every colour of the board's palette, and of any it had before, becomes that place in the new one. */
  const pickPalette = useCallback(
    (next: Palette) => {
      const engine = engineRef.current;
      if (!engine) return;
      const map = swaps(next, [boardPalette.get(), DEFAULT_PALETTE, ...PALETTES, ...assetsOf("palette").flatMap((a) => readPalette(a.data) ?? [])]);
      boardPalette.set(next);
      const { api } = engine;
      const elements = api.getSceneElementsIncludingDeleted().map((e) => {
        const next = e.isDeleted ? null : recolour(e, map);
        return next ? newElementWith(next, {}, true) : e;
      });
      api.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
      boardSync.localChange(api.getSceneElementsIncludingDeleted() as unknown as SyncElement[], pickAppState(api.getAppState(), h.snapToGrid));
    },
    [boardSync, h],
  );
  const toggleLibrary = useCallback(() => setLibraryOpen((o) => !o), []);
  /** Opens the library where what was just saved is shown. */
  const showSaved = useCallback(() => {
    setLibraryTab("yours");
    setLibraryOpen(true);
  }, []);
  const exitPresenting = useCallback(() => setPresenting(false), []);
  // Stable on purpose: the history panel re-runs its load effect whenever this changes, and every
  // flush updates the sync status (a re-render), so a fresh arrow here looped forever.
  const flushNow = useCallback(() => boardSync.flush(), [boardSync]);

  useEffect(installPageZoomGuard, []);
  // Bullets, checkboxes and list continuation while typing on the board.
  useEffect(() => (canEdit ? installTextShortcuts() : undefined), [canEdit]);
  useEffect(
    () =>
      canEdit
        ? installTextFormat((t) => {
            const api = engineRef.current?.api;
            api?.updateScene({ elements: api.getSceneElementsIncludingDeleted().map((e) => (e.id === t.id ? t : e)), captureUpdate: CaptureUpdateAction.EVENTUALLY });
          })
        : undefined,
    [canEdit],
  );
  useEffect(() => (engine ? installEngineToasts(engine.api) : undefined), [engine]);
  // A drag in the panel is for what is selected as it begins; a board that is gone takes no more changes.
  useEffect(
    () => (engine ? setTarget(() => ((engine.app as unknown as { unmounted?: boolean }).unmounted ? "gone" : Object.keys(chosenIds(engine.api.getAppState())).sort().join())) : undefined),
    [engine],
  );
  // Copy and paste style, from their keys and the menu, carry everything a style is here (see look.ts).
  useEffect(() => {
    if (!engine || !canEdit) return;
    const { api, app } = engine;
    const chosen = () => api.getSceneElements().filter((e) => api.getAppState().selectedElementIds[e.id]);
    const say = (message: string) => api.setToast({ message, duration: TOAST_MS.info, closable: true });
    const replace = (name: string, perform: () => void) =>
      api.registerAction({
        ...app.actionManager.actions[name],
        perform: () => {
          // After the engine is done with this key, which clears its messages.
          setTimeout(perform);
          return false;
        },
      } as never);
    replace("addToLibrary", () => {
      saveComponent(engine).then(
        (made) => say(made ? `“${made.name}” is in your library.` : "Select something to keep it in your library."),
        (err) => say(err instanceof TooLarge ? "That is too much for one component. Select less of it." : "That couldn't be added to your library."),
      );
    });
    replace("copyStyles", () => {
      const all = api.getSceneElements();
      const look = capsOf(chosen(), new Map(all.map((e) => [e.id, e]))).may("copyStyle") ? lookOf(chosen(), all) : null;
      if (look) copyLook(look);
      say(look ? "Style copied. Select something else and paste it." : "Select shapes, lines, drawings or texts, one kind at a time, to copy a style.");
    });
    replace("pasteStyles", () => {
      const look = copiedLook();
      if (look) void applyLook(engine, new Set(chosen().map((e) => e.id)), look);
      else say("Copy a style first.");
    });
  }, [engine, canEdit]);
  // Drawings end with their gesture: a click on a shape ends an arrow there, a lost release is delivered.
  useEffect(() => (engine && stage.current ? installDrawingGuard(stage.current, engine, () => highlighter.current.on) : undefined), [engine]);
  // A click on text that is already selected starts writing in it.
  useEffect(() => {
    if (!engine || !canEdit || !stage.current) return;
    return installClickToEdit(stage.current, engine, (e) => (noteEdit.current = e.groupIds[0] ?? null));
  }, [engine, canEdit]);
  useEffect(() => {
    const el = stage.current;
    const mark = (e: MouseEvent) => (doubleClicked.current = { time: Date.now(), x: e.clientX, y: e.clientY });
    // By now the engine has opened its editor if it was going to (groups open theirs from onChange).
    const caret = (e: MouseEvent) => el && e.target instanceof HTMLCanvasElement && placeCaret(el, { x: e.clientX, y: e.clientY });
    // A click after leaving a note's text is a new choice: stop holding the note selected.
    const release = () => (escapeTo.current = null);
    const press = (e: PointerEvent) => {
      if (!(e.target as Element).closest(".excalidraw")) return;
      pressed.current = { x: e.clientX, y: e.clientY };
      // The panel's place on the right (see its wrapper below), and a little around it for an unsteady hand.
      setPanelAside(e.clientX > window.innerWidth - 308 && e.clientY > 60 && e.clientY < window.innerHeight - 76);
    };
    el?.addEventListener("pointerdown", press, true);
    el?.addEventListener("dblclick", mark, true);
    window.addEventListener("dblclick", caret);
    window.addEventListener("pointerdown", release, true);
    return () => {
      el?.removeEventListener("pointerdown", press, true);
      el?.removeEventListener("dblclick", mark, true);
      window.removeEventListener("dblclick", caret);
      window.removeEventListener("pointerdown", release, true);
    };
  }, []);

  const setTool = useCallback(
    (type: string, e?: PressEvent) => {
      const api = h.api;
      if (!api) return;
      disarm();
      setRoller(null);
      if (type.startsWith("shape:")) {
        // Library shapes are drawn by dragging over the board (see the overlay below).
        api.setActiveTool({ type: "selection" });
        api.updateScene({ appState: { selectedElementIds: {}, selectedGroupIds: {} } as never, captureUpdate: CaptureUpdateAction.NEVER });
        leaveHighlighter();
        arm(type.slice(6));
        toolPicked(type);
        // The overlay keeps the pointer from the engine, so nothing else would bring its pen in time.
        api.updateScene({ appState: penToAppState(pen.with(readPreferences(), type)) as never, captureUpdate: CaptureUpdateAction.NEVER });
        return refocus(e);
      }
      if (type === "highlighter") {
        enterHighlighter(api, highlighter.current.settings);
        return refocus(e);
      }
      leaveHighlighter();
      if (type === "sticky") {
        // A new note is written straight away.
        const note = insertStickyNote(api);
        api.setActiveTool({ type: "selection" });
        editContainer(note.id);
      } else if (type === "richtext" || type === "code") {
        insertRichBlock(api, { code: type === "code" });
        api.setActiveTool({ type: "selection" });
        return;
      } else if (type === "textbox") {
        const box = insertTextBox(api);
        api.setActiveTool({ type: "selection" });
        engineRef.current?.editText(box.id);
        return;
      } else api.setActiveTool({ type } as never);
      if (type !== "image") refocus(e);
    },
    [h, refocus, enterHighlighter, leaveHighlighter, arm, disarm, editContainer, toolPicked, pen],
  );

  const openFile = useCallback(
    async (file: File) => {
      const api = h.api;
      if (!api) return;
      try {
        const data = await loadFromBlob(file, api.getAppState(), api.getSceneElements());
        if (data.files) api.addFiles(Object.values(data.files));
        applySettings(settingsInFile(await file.text()));
        api.updateScene({
          elements: data.elements,
          appState: { viewBackgroundColor: data.appState.viewBackgroundColor } as never,
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
        api.scrollToContent(undefined, { fitToContent: true });
        api.setToast({ message: `Opened ${file.name}. Undo brings back the drawing that was here before.`, duration: TOAST_MS.warning, closable: true });
      } catch {
        api.setToast({ message: `${file.name} isn't a board file Drawlith can open.`, duration: TOAST_MS.error, closable: true });
      }
    },
    [h, applySettings],
  );

  /** Your Home View of this page, or without one, where the page starts by itself. */
  const goHome = useCallback(async () => {
    const home = await openHome(sceneId, undefined);
    const api = h.api;
    if (!api) return;
    api.updateScene({ appState: viewState(home ?? startOf(api.getSceneElements(), screenSize(outlineCovers)) ?? EMPTY_VIEW) as never, captureUpdate: CaptureUpdateAction.NEVER });
    refocus();
  }, [h, sceneId, outlineCovers, refocus]);
  const setHome = useCallback(async (reset = false) => {
    const api = h.api;
    if (!api) return;
    try {
      await keepHome(sceneId, reset ? null : readView(api.getAppState()));
      setHasHome(!reset);
      api.setToast({ message: reset ? "Starting view reset. This page opens where its content begins." : "Starting view set. This page now opens here.", duration: TOAST_MS.info, closable: true });
    } catch {
      return api.setToast({ message: "The starting view couldn't be saved on this device.", duration: TOAST_MS.error, closable: true });
    }
    refocus();
    if (!me.isGuest) void pushHome(sceneId).catch(() => {});
  }, [h, sceneId, me.isGuest, refocus]);

  // Drawlith's own shortcuts, taken before the engine sees them.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      const target = e.target as HTMLElement | null;
      // Whatever you do next ends the hold on the container you just left (see Escape below).
      if (e.key !== "Escape") escapeTo.current = null;
      // Escape while writing in a note or text box: the edit is kept and the container is selected.
      if (e.key === "Escape" && target?.matches("textarea.excalidraw-wysiwyg") && h.api) {
        const edited = h.api.getAppState().editingTextElement;
        const els = h.api.getSceneElements();
        const t = edited && els.find((x) => x.id === edited.id);
        const c = t && ((t as { containerId?: string | null }).containerId ? els.find((x) => x.id === (t as { containerId?: string }).containerId) : containerOf(t, els));
        escapeTo.current = c && isContainer(c) ? { id: c.id, until: Date.now() + 400 } : null;
        // The editor closes on this Escape; the board must not also take it (it would reset the selection).
        if (escapeTo.current) target.addEventListener("keydown", (k) => k.stopPropagation(), { once: true });
        return;
      }
      if (target?.closest("input, textarea, select, [data-select], [contenteditable=true]")) return;
      // In an open menu or window plain keys are its own: they move in it and close it, and never pick a tool.
      if (!e.ctrlKey && !e.metaKey && !e.altKey && target?.closest("dialog, [role=menu], [role=dialog]:not([aria-modal])")) return;
      // In the Layers list these pick and rename the row.
      if ((e.key === "Enter" || e.key === "F2") && target?.closest("[role=tree]")) return;
      // Enter or F2 on a selected note or text box starts writing in it.
      const box = (e.key === "Enter" || e.key === "F2") && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && canEdit && h.api
        ? selectedContainer(h.api.getSceneElements().filter((x) => h.api!.getAppState().selectedElementIds[x.id]), h.api.getSceneElements())
        : null;
      if (box) {
        e.preventDefault();
        e.stopPropagation();
        return editContainer(box.id);
      }
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      let handled = true;
      if (mod && (key === "/" || (e.shiftKey && key === "p"))) setDialog("commands");
      else if (mod && !e.shiftKey && !e.altKey && key === "h" && canEdit) {
        e.preventDefault();
        setDialog("replace");
      } else if (mod && !e.shiftKey && key === "f") {
        setFindQuery("");
        setDialog("find");
      }
      // Layout: Ctrl+\ (or Alt+Z) for Zen, Alt+1 to 6 for the left panel, the properties, the tools, the top right bar, the zoom controls and the top left bar.
      else if ((mod && e.code === "Backslash") || (e.altKey && !mod && e.code === "KeyZ")) toggleZen();
      else if (e.altKey && !mod && e.code === "Digit1") setOutlineOpen((o) => !o);
      else if (e.altKey && !mod && e.code === "Digit2") togglePanel();
      else if (e.altKey && !mod && e.code === "Digit3") toggleTray();
      else if (e.altKey && !mod && !narrow && e.code === "Digit4") toggleTop();
      else if (e.altKey && !mod && !narrow && e.code === "Digit5") toggleView();
      else if (e.altKey && !mod && !narrow && e.code === "Digit6") toggleBoard();
      else if (e.key === "F2" && !mod && !e.altKey) {
        if (role === "owner" && onBoardPage) setRenameRequest((n) => n + 1);
        else if (pages?.canEdit) pages.renamePage(sceneId);
      }
      else if (mod && e.shiftKey && key === "e") setDialog("export");
      else if (mod && !e.shiftKey && key === "o") {
        if (canEdit) fileInput.current?.click();
      } else if (e.altKey && key === "/") {
        // The engine's statistics panel is part of its hidden interface.
      } else if (mod || e.altKey) handled = false;
      else if (e.key === "Escape" && roller) setRoller(null);
      else if (e.key === "Escape" && armed.current) disarm();
      else if (e.key === "Escape" && zenRef.current && !Object.keys(h.api?.getAppState().selectedElementIds ?? {}).length) setZen(false);
      else if (e.key === "?") setDialog("shortcuts");
      else if (key === "n" && canEdit) setTool("sticky");
      else if (key === "b" && canEdit) setTool("textbox");
      else if (key === "m" && canEdit) setTool("richtext");
      else if (key === "g" && canEdit) setTool("highlighter");
      // The engine's hidden eyedropper (I, Shift+S): with nothing selected it silently made a sampled
      // colour the default for every new shape. Drawlith's eyedropper is in the colour panels.
      else if (key === "i" || (e.shiftKey && key === "s")) {}
      else handled = false;
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [canEdit, setTool, disarm, toggleZen, setOutlineOpen, togglePanel, toggleTray, toggleTop, toggleView, toggleBoard, narrow, setZen, role, onBoardPage, pages, sceneId, h, editContainer, roller]);

  /* eslint-disable react-hooks/refs -- these callbacks only run from the palette's event handlers, never during render */
  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [];
    let group: CommandGroup = "Tools";
    const add = (id: string, label: string, fn: () => void, icon?: Command["icon"], shortcut?: string, keywords?: string) =>
      list.push({ id, label, run: fn, icon, shortcut, keywords, group });
    /** An action of the shared list, by its name there. Those that work on a selection say so when there is too little of it. */
    const act = (name: ActionName, { fn, needs = 0, keywords }: { fn?: () => void; needs?: number; keywords?: string } = {}) => {
      const a = ACTIONS[name];
      add(name, a.label.replace(/…$/, ""), () => {
        if (needs && Object.keys(h.api?.getAppState().selectedElementIds ?? {}).length < needs) {
          return h.api?.setToast({ message: needs === 1 ? "Select something first." : `Select ${needs === 2 ? "two" : "three"} or more things first.`, duration: TOAST_MS.info, closable: true });
        }
        const api = h.api;
        const ids = api?.getAppState().selectedElementIds ?? {};
        const all = api?.getSceneElements() ?? [];
        if (needs && !permits(capsOf(all.filter((e) => ids[e.id]), new Map(all.map((e) => [e.id, e])), api?.getAppState().editingGroupId ?? null), name))
          return api?.setToast({ message: "That doesn't apply to what is selected.", duration: TOAST_MS.info, closable: true });
        if (fn) fn();
        else run(name);
      }, a.icon, a.shortcut, keywords);
    };
    for (const t of Object.values(TOOLS) as Tool[]) if (canEdit || t.type === "hand" || t.type === "laser") add(`tool-${t.type}`, nameOf(t), () => setTool(t.type), t.icon, t.key, t.also);
    if (canEdit) {
      act("keepTool", { fn: () => engine?.app.toggleLock("ui"), keywords: "lock tool drawing several" });
      group = "Edit";
      act("undo");
      act("redo");
      act("selectAll");
      act("duplicateSelection", { needs: 1, keywords: "selection copy" });
      act("copyStyles", { needs: 1, keywords: "format painter look" });
      act("pasteStyles", { needs: 1, keywords: "format painter look" });
      act("toggleElementLock", { needs: 1, keywords: "unlock selection" });
      act("hyperlink", { needs: 1, keywords: "url" });
      act("addToLibrary", { needs: 1, keywords: "selection component save" });
      act("deleteSelectedElements", { needs: 1, keywords: "selection remove" });
      act("group", { needs: 2, keywords: "selection" });
      act("ungroup", { needs: 1, keywords: "selection" });
      for (const name of ["bringToFront", "bringForward", "sendBackward", "sendToBack"] as const) act(name, { needs: 1, keywords: "order layer above below" });
      for (const name of ["alignLeft", "alignHorizontallyCentered", "alignRight", "alignTop", "alignVerticallyCentered", "alignBottom"] as const) act(name, { needs: 2, keywords: "arrange line up" });
      for (const name of ["distributeHorizontally", "distributeVertically"] as const) act(name, { needs: 3, keywords: "distribute arrange spacing" });
      for (const name of ["flipHorizontal", "flipVertical"] as const) act(name, { needs: 1, keywords: "mirror" });
      act("open", { fn: () => fileInput.current?.click(), keywords: "import" });
      group = "Shapes";
      for (const d of SHAPES) {
        const type = toolOf(d);
        if (type.startsWith("shape:")) add(`tool-${type}`, d.label, () => setTool(type), "shapes", undefined, `shape ${d.category}`);
      }
    }
    group = "View";
    act("find", { fn: () => setDialog("find"), keywords: "search text" });
    if (canEdit) act("replace", { fn: () => setDialog("replace"), keywords: "change words rename" });
    act("zoomIn");
    act("zoomOut");
    act("resetZoom");
    act("zoomToFit");
    act("zoomToFitSelection", { needs: 1, keywords: "zoom" });
    add("home", "Go to start", () => void goHome(), "home", undefined, "home starting beginning view position");
    add("set-home", "Set starting view", () => void setHome(), "home", undefined, "home current opens position");
    if (hasHome) add("reset-home", "Reset starting view", () => void setHome(true), undefined, undefined, "home remove clear automatic position");
    act("gridMode", { keywords: "hide lines" });
    act("snapToGrid", { fn: toggleSnapToGrid, keywords: "on off magnet" });
    act("objectsSnapMode", { keywords: "on off magnet guides" });
    add("theme", theme === "dark" ? "Switch to light theme" : "Switch to dark theme", () => setTheme(theme === "dark" ? "light" : "dark"), theme === "dark" ? "sun" : "moon", "dark mode appearance");
    act("present", { fn: () => setPresenting(true), keywords: "slides" });
    group = "Layout";
    add("zen", zen ? "Leave Zen mode" : "Zen mode: hide everything but the board", toggleZen, "eye", ACTIONS.zen.shortcut, "focus distraction free hide ui fullscreen");
    add("outline", outlineOpen ? "Hide the outline and layers" : "Show the outline and layers", () => setOutlineOpen((o) => !o), "outline", ACTIONS.leftPanel.shortcut, "left panel sidebar contents");
    add("layers", "Show layers", () => {
      setLeftTab("layers");
      setOutlineOpen(true);
    }, "layers", undefined, "order hide lock rename z-index stack");
    if (canEdit) add("panel", layout.panel === "hidden" ? "Show the properties panel" : "Hide the properties panel", togglePanel, "sliders", ACTIONS.properties.shortcut, "inspector style right sidebar");
    if (canEdit && !narrow) add("panel-size", layout.panel === "full" ? "Properties: small bar by the selection" : "Properties: full panel on the right", () => setPanel(layout.panel === "full" ? "compact" : "full"), "sliders", undefined, "compact inspector");
    add("tray", layout.tray === "hidden" ? "Show the toolbar" : "Hide the toolbar", toggleTray, "shapes", ACTIONS.toolbar.shortcut, "tools bottom tray");
    add("tray-full", "Toolbar: icons and labels", () => setTray("full"), "textLeft", undefined, "tray layout show labels expanded");
    add("tray-compact", "Toolbar: icons only", () => setTray("compact"), "shapes", undefined, "tray layout compact");
    if (canEdit)
      add("tray-customize", "Customize the toolbar", () => {
        if (layout.tray === "hidden") toggleTray();
        setCustomizing(true);
      }, "sliders", undefined, "tools reorder pin hide restore show arrange workspace preset notes diagrams mathematics computer science");
    if (!narrow) {
      add("board-bar", layout.board ? "Collapse the top left bar" : "Expand the top left bar", toggleBoard, "sidebar", ACTIONS.boardBar.shortcut, "minimize hide header name pages back");
      add("top", layout.top ? "Collapse the top right bar" : "Expand the top right bar", toggleTop, "sidebar", ACTIONS.topBar.shortcut, "minimize hide header share saved");
      add("zoom-controls", layout.view ? "Collapse the zoom controls" : "Expand the zoom controls", toggleView, "fit", ACTIONS.zoomBar.shortcut, "minimize hide undo view");
    }
    group = "Board";
    if (pages) act("pages", { fn: () => pages.setNavigatorOpen(true), keywords: "navigator documents next previous" });
    if (role === "owner" && onBoardPage) act("rename", { fn: () => setRenameRequest((n) => n + 1), keywords: "title name" });
    if (canShare) add("share", "Share board", () => setDialog("share"), "user", undefined, "invite link collaborate");
    if (hasVersions) act("history", { fn: () => setDialog("history"), keywords: "restore versions" });
    act("export", { fn: () => setDialog("export"), keywords: "download png svg pdf" });
    act("copyAsPng", { keywords: "picture image clipboard" });
    if (canEdit) {
      add("palette", "Change the board's colours", () => setDialog("palette"), "palette", undefined, "palette theme recolour");
      for (const [c, n] of BACKGROUNDS) add(`bg:${c}`, `Background: ${n}`, () => run("changeViewBackgroundColor", { viewBackgroundColor: c }), "palette", undefined, "board colour paper");
      add("save-template", "Save this board as a template", () => setTemplating("board"), "library", undefined, "reuse");
      add("library", "Show or hide the library", toggleLibrary, "library");
      add("icons", "Add an icon", () => {
        setLibraryTab("icons");
        setLibraryOpen(true);
      }, "library", undefined, "symbol pictogram search");
      add("polished", "Make it polished", () => runStyle("drawlith:finish", "polished"), "palette", undefined, "clean neat straight finish selection board");
      add("sketch", "Make it a sketch", () => runStyle("drawlith:finish", "sketch"), "pen", undefined, "rough hand drawn draft finish selection board");
      add("templates", "Start from a template", () => {
        setLibraryTab("templates");
        setLibraryOpen(true);
      }, "library", undefined, "flowchart mind map slides poster diagram");
    }
    act("settings", { fn: () => router.push("/settings"), keywords: "preferences grid default theme" });
    act("shortcuts", { fn: () => setDialog("shortcuts"), keywords: "keys help" });
    if (!me.isGuest) add("boards", "Go to all boards", () => router.push("/"), "boards", undefined, "dashboard home");
    return list;
  }, [h, engine, pages, toggleBoard, layout.board, goHome, setHome, hasHome, toggleSnapToGrid, canEdit, role, me.isGuest, theme, setTheme, setTool, run, runStyle, canShare, hasVersions, toggleLibrary, router, zen, toggleZen, outlineOpen, setOutlineOpen, setLeftTab, layout.panel, layout.tray, layout.top, layout.view, togglePanel, setPanel, toggleTray, setTray, toggleTop, toggleView, narrow, onBoardPage]);
  /* eslint-enable react-hooks/refs */

  const entry = (name: ActionName) => ({ label: ACTIONS[name].label, icon: ACTIONS[name].icon, shortcut: ACTIONS[name].shortcut });
  const menuItems: MenuEntry[] = [
    // The folded top bar's buttons.
    ...(topFolded && canShare ? ([{ id: "share", label: "Share…", icon: "link" }] as const) : []),
    ...(topFolded && hasVersions ? ([{ ...entry("history"), id: "history" }] as const) : []),
    ...(topFolded && (canShare || hasVersions) ? (["separator"] as const) : []),
    ...(canEdit
      ? ([
          { ...entry("open"), id: "open" },
          { id: "image", label: "Insert an image…", icon: "image", shortcut: TOOLS.image.key },
        ] as const)
      : []),
    { ...entry("export"), id: "export" },
    "separator",
    ...(pages ? ([{ ...entry("pages"), id: "pages" }] as const) : []),
    { ...entry("leftPanel"), id: "outline", checked: outlineOpen },
    { ...entry("present"), id: "present" },
    ...(role === "owner" && onBoardPage ? ([{ ...entry("rename"), id: "rename" }] as const) : []),
    { ...entry("find"), id: "find" },
    { ...entry("commands"), id: "commands" },
    // The zoom menu has these where there is room for it.
    ...(narrow
      ? ([
          { id: "home", label: "Go to start", icon: "home" },
          { id: "set-home", label: "Set starting view" },
          ...(hasHome ? ([{ id: "reset-home", label: "Reset starting view" }] as const) : []),
        ] as const)
      : []),
    "separator",
    ...(hasVersions && narrow ? ([{ ...entry("history"), id: "history" }] as const) : []),
    ...(canEdit
      ? ([
          {
            id: "background",
            label: "Background",
            swatch: ui?.background ?? "#ffffff",
            submenu: BACKGROUNDS.map(([c, n]) => ({ id: `bg:${c}`, label: n, swatch: c, checked: ui?.background.toLowerCase() === c ? true : undefined })),
          },
          { id: "palette", label: "Board colours…", icon: "palette" },
        ] as const)
      : []),
    { heading: "Grid on this board" },
    { ...entry("gridMode"), id: "grid", checked: ui?.gridOn ?? false },
    { ...entry("snapToGrid"), id: "snap-grid", checked: snapToGrid },
    "separator",
    { ...entry("objectsSnapMode"), id: "snap", checked: ui?.snapOn ?? false },
    { id: "theme", label: "Dark theme", icon: "moon", checked: theme === "dark" },
    {
      id: "layout",
      label: "Layout",
      icon: "sidebar",
      submenu: [
        { ...entry("zen"), id: "zen", checked: zen },
        "separator",
        { ...entry("leftPanel"), id: "outline", checked: outlineOpen },
        ...(canEdit ? ([{ ...entry("properties"), id: "panel", checked: layout.panel !== "hidden" }] as const) : []),
        { ...entry("toolbar"), id: "tray", checked: layout.tray !== "hidden" },
        { id: "tray-labels", label: "Toolbar labels", icon: "textLeft", checked: (layout.tray === "hidden" ? layout.lastTray : layout.tray) === "full" },
        ...(narrow
          ? []
          : ([
              { ...entry("boardBar"), id: "board-bar", checked: layout.board },
              { ...entry("topBar"), id: "top", checked: layout.top },
              { ...entry("zoomBar"), id: "zoom-controls", checked: layout.view },
            ] as const)),
      ],
    },
    "separator",
    { ...entry("settings"), id: "settings" },
    ...(me.isGuest ? [] : ([{ id: "boards", label: "All boards", icon: "boards" }] as const)),
  ];
  const onMenu = (id: string) => {
    if (id === "open") fileInput.current?.click();
    else if (id === "image") setTool("image");
    else if (id.startsWith("bg:")) run("changeViewBackgroundColor", { viewBackgroundColor: id.slice(3) });
    else if (id === "grid") run("gridMode");
    else if (id === "snap-grid") toggleSnapToGrid();
    else if (id === "snap") run("objectsSnapMode");
    else if (id === "theme") setTheme(theme === "dark" ? "light" : "dark");
    else if (id === "outline") setOutlineOpen((o) => !o);
    else if (id === "zen") toggleZen();
    else if (id === "panel") togglePanel();
    else if (id === "tray") toggleTray();
    else if (id === "board-bar") toggleBoard();
    else if (id === "top") toggleTop();
    else if (id === "zoom-controls") toggleView();
    // Labels on or off, and the toolbar shown so the change can be seen.
    else if (id === "tray-labels") setTray((layout.tray === "hidden" ? layout.lastTray : layout.tray) === "full" ? "compact" : "full");
    else if (id === "rename") setRenameRequest((n) => n + 1);
    else if (id === "present") setPresenting(true);
    else if (id === "home") void goHome();
    else if (id === "set-home") void setHome();
    else if (id === "reset-home") void setHome(true);
    else if (id === "settings") router.push("/settings");
    else if (id === "boards") router.push(folderId ? `/?folder=${folderId}` : "/");
    else if (id === "pages") pages?.setNavigatorOpen(true);
    else if (id !== "background" && id !== "layout") setDialog(id as DialogName);
  };

  const onPointerUpdate = useCallback(
    ({ pointer, button }: { pointer: { x: number; y: number; tool: "pointer" | "laser" }; button: "down" | "up" }) => {
      h.room?.sendPointer({
        x: pointer.x,
        y: pointer.y,
        tool: pointer.tool,
        button,
        selectedElementIds: h.api?.getAppState().selectedElementIds as Record<string, true> | undefined,
      });
    },
    [h],
  );

  const all = useMemo(() => {
    void ui;
    return new Map<string, ExcalidrawElement>((h.api?.getSceneElementsIncludingDeleted() ?? []).map((e) => [e.id, e]));
  }, [ui, h]);

  const ready = engine && ui;
  const hasProperties = !!ui && (ui.selected.length > 0 || ui.tool === "highlighter" || ui.tool === "frame");
  // Selected words have a bar and a panel of their own, in the same place.
  const wordsChosen = useSyncExternalStore(selection.subscribe, () => !!selection.get(), () => false);
  const panelOpen = !!ready && canEdit && !narrow && panelOn && !zen && !libraryOpen && hasProperties && !wordsChosen;
  const prefs = usePreferences();
  // Preferences changed while the board is open: the next shape takes them (see onChange).
  useEffect(() => h.api?.updateScene({ appState: {} as never, captureUpdate: CaptureUpdateAction.NEVER }), [h, prefs]);
  const dock = dockLayout({ width, narrow, canEdit, open: layout.view, density: layout.tray, tools: prefs });
  // "Keep the tool after drawing" from your preferences, once the board is up.
  const lockedOnce = useRef(false);
  useEffect(() => {
    if (!engine || lockedOnce.current) return;
    lockedOnce.current = true;
    if (readPreferences().keepTool && !engine.api.getAppState().activeTool.locked) engine.app.toggleLock("ui");
  }, [engine]);
  useEffect(() => {
    if (!ready || namedNew.current || !prefs.nameNewBoards || !isNew || role !== "owner" || !onBoardPage || props.exit || me.isGuest) return;
    namedNew.current = true;
    setRenameRequest((n) => n + 1);
  }, [ready, isNew, role, onBoardPage, props.exit, me.isGuest, prefs.nameNewBoards]);
  return (
    <div className="sheet-face fixed inset-0 text-ink">
      <div ref={stage} className={`engine absolute inset-0 ${ui?.tool === "text" ? "tool-text" : ""}`}>
        <Excalidraw
          excalidrawAPI={attach}
          initialData={initialData}
          onChange={onChange}
          onPointerUpdate={onPointerUpdate}
          isCollaborating={peers.length > 0}
          viewModeEnabled={!canEdit || presenting}
          theme={theme}
          name={name}
          autoFocus
          aiEnabled={false}
          generateIdForFile={generateIdForFile}
          onLibraryChange={onLibraryChange}
          UIOptions={UI_OPTIONS}
          validateEmbeddable={validateEmbeddable}
          renderEmbeddable={(element, appState) =>
            isRichBlock(element) ? <RichBlock element={element} appState={appState} api={h.api} canEdit={canEdit && !presenting} /> : null
          }
        />
        {armedShape && h.api && shapeById(armedShape) && <ShapeOverlay def={shapeById(armedShape)!} api={h.api} onPlaced={shapePlaced} onDone={() => setTool("selection")} />}
        {roller && engine && !presenting && <StyleRoller look={roller} engine={engine} onDone={() => setRoller(null)} />}
        {gapAxis && ui && ui.selected.length > 1 && <GapMarks selected={ui.selected} editingGroup={ui.editingGroup} axis={gapAxis} view={view} />}
        {menu && engine && ui && <ContextMenu state={menu} engine={engine} selected={ui.selected} ui={ui} onClose={() => setMenu(null)} />}
        {ready && canEdit && !presenting && !zen && !wordsChosen && layout.panel !== "hidden" && (
          <StyleBar
            ui={ui}
            all={all}
            run={runStyle}
            view={view}
            pressed={pressed}
            narrow={narrow}
            onDone={() => refocus()}
            onLibrary={showSaved}
            left={outlineCovers ? 312 : dock.stacked ? 186 : 0}
            right={!narrow && (panelOpen || libraryOpen) ? 300 : 0}
            onShowPanel={!narrow && !panelOn && hasProperties ? () => showPanel(true) : undefined}
            panel={panelOpen}
            highlighter={highlighterSettings} fileUrl={fileUrl}
          />
        )}
      </div>

      {ui?.count === 0 && canEdit && !presenting && prefs.hints && <EmptyBoardHint narrow={narrow} tray={zen ? "away" : layout.tray === "hidden" ? "hidden" : "shown"} />}
      {ui?.drawingPath && ui.tool !== "highlighter" && prefs.hints && (
        <p role="status" className="rise pointer-events-none fixed inset-x-0 top-16 z-30 mx-auto w-fit rounded-full bg-inst px-3.5 py-1.5 text-[13px] text-on-inst-muted shadow-inst">
          Click to add a bend. <span className="text-on-inst">Click a shape, double-click or press Enter</span> to finish.
        </p>
      )}

      {/* While presenting, the frames get the whole screen. */}
      <div className={presenting ? "hidden" : "contents"}>
      {/* Instruments float over the canvas; the layer itself lets pointer events through. */}
      <div
        inert={zen}
        className={`pointer-events-none fixed inset-x-2 top-2 z-30 flex items-start justify-between gap-2 transition-[opacity,translate] duration-200 ease-out sm:inset-x-3 sm:top-3 ${zen ? "-translate-y-2 opacity-0" : ""}`}
      >
        {props.exit ? (
          <Instrument label="Drawing">
            <button
              type="button"
              onClick={props.exit.run}
              className="flex h-9 items-center gap-1.5 rounded-[8px] pr-3 pl-2 text-[14px] font-semibold hover:bg-inst-2"
            >
              <Icon name="back" size={16} />
              {props.exit.label}
            </button>
          </Instrument>
        ) : (
          <BoardChip
            name={name}
            folder={folderId && folderName ? { id: folderId, name: folderName } : null}
            page={(narrow ? severalPages : !boardFolded) || pages?.navigatorOpen ? <PageSwitch narrow={narrow} /> : undefined}
            canRename={role === "owner"}
            onRename={rename}
            showBack={!me.isGuest}
            narrow={narrow}
            collapsed={boardFolded}
            // Not while naming in a folded bar: it is only open until the name is done.
            onFold={
              narrow || (namingBoard && !layout.board)
                ? undefined
                : (e) => {
                    toggleBoard();
                    refocus(e);
                  }
            }
            onNaming={setNamingBoard}
            renameRequest={renameRequest}
          />
        )}
        {/* A phone gives the whole row to the name while it is being written. */}
        <div className={narrow && namingBoard ? "hidden" : "contents"}>
        {guestDraft && (
          <Instrument className="ml-auto" label="Save">
            <a
              href={`/login?next=${encodeURIComponent(`/board?id=${sceneId}`)}`}
              title="This board is saved in this browser. Sign in to keep it in your account and open it anywhere."
              className="flex h-9 items-center rounded-[8px] px-3 text-[14px] font-semibold hover:bg-inst-2"
            >
              Sign in to save
            </a>
          </Instrument>
        )}
        <BoardActions
          status={status}
          onStatus={saveNotice.toggle}
          peers={peers}
          narrow={narrow}
          open={layout.top}
          onFold={(e) => {
            toggleTop();
            refocus(e);
          }}
          onShare={canShare ? () => setDialog("share") : undefined}
          onHistory={hasVersions ? () => setDialog("history") : undefined}
          onPresent={() => setPresenting(true)}
          menu={menuItems}
          onMenu={onMenu}
          onUndo={canEdit ? () => run("undo") : undefined}
          onRedo={canEdit ? () => run("redo") : undefined}
        />
        </div>
      </div>

      {panelOpen && (
        <div className="pointer-events-none fixed top-[68px] right-3 bottom-[84px] z-30 flex items-start">
          <PropertiesPanel ui={ui} all={all} run={runStyle} onMinimize={(e) => { setPanel("hidden"); focusNext(e, "Show the properties"); }} onHide={() => showPanel(false)} onLibrary={showSaved} onDone={() => refocus()} highlighter={highlighterSettings} fileUrl={fileUrl} />
        </div>
      )}

      {libraryOpen && engine && ui && (
        <div
          className={`pointer-events-none fixed z-30 flex ${narrow ? "inset-x-2 bottom-[68px] max-h-[55dvh] justify-center" : "top-[68px] right-3 bottom-[84px]"}`}
        >
          <LibraryPanel engine={engine} items={libraryItems} hasSelection={ui.selected.length > 0} onPointerDone={() => refocus()} onSaveTemplate={() => setTemplating(ui.selected.length ? "selection" : "board")} tab={libraryTab} onTab={setLibraryTab} onClose={() => { setLibraryOpen(false); refocus(); }} />
        </div>
      )}

      <div
        inert={zen}
        className={`pointer-events-none fixed inset-x-2 bottom-2 z-30 grid grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(0,1fr)] items-end transition-[opacity,translate] duration-200 ease-out sm:inset-x-3 sm:bottom-3 ${narrow ? "" : "gap-2"} ${zen ? "translate-y-2 opacity-0" : ""}`}
      >
        {/* One grid, so the controls and the toolbar take room from each other and never lie on top. */}
        <div>
          {!narrow && ui && (
            <ViewControls
              zoom={ui.zoom}
              canEdit={canEdit}
              stacked={dock.stacked}
              open={layout.view}
              onFold={(e) => {
                toggleView();
                refocus(e);
              }}
              run={run}
              onGoHome={() => void goHome()}
              onSetHome={() => void setHome()}
              onResetHome={hasHome ? () => void setHome(true) : undefined}
              onShortcuts={() => setDialog("shortcuts")}
              outlineOpen={outlineOpen}
              onOutline={() => setOutlineOpen((o) => !o)}
            />
          )}
        </div>
        <div className="min-w-0">
        {layout.tray === "hidden" ? (
          <RestoreTab label="Show the toolbar" shortcut={ACTIONS.toolbar.shortcut!} onPress={toggleTray} />
        ) : (
        <ToolTray
          tool={ui?.tool ?? "selection"}
          locked={ui?.locked ?? false}
          canEdit={canEdit}
          narrow={narrow}
          dock={dock}
          density={layout.tray}
          customizing={customizing}
          onCustomize={setCustomizing}
          onLayout={setTray}
          penDetected={ui?.penDetected ?? false}
          penMode={ui?.penMode ?? false}
          libraryOpen={libraryOpen}
          onTool={setTool}
          onLock={() => {
            engine?.app.toggleLock("ui");
            refocus();
          }}
          onPenMode={() => {
            engine?.app.togglePenMode(!ui?.penMode);
            refocus();
          }}
          onLibrary={toggleLibrary}
        />
        )}
        </div>
      </div>

      {/* The properties were put away: a tab at the edge brings them back. */}
      {ready && canEdit && !zen && !libraryOpen && layout.panel === "hidden" && hasProperties && (
        <div className="pointer-events-none fixed top-1/2 right-0 z-30 -translate-y-1/2">
          <RestoreTab side="right" label="Show the properties" shortcut={ACTIONS.properties.shortcut!} onPress={(e) => { setPanelAside(false); togglePanel(); focusNext(e, "Minimize properties"); }} />
        </div>
      )}

      {/* Zen: only the board, and one quiet way back. */}
      {zen && (
        <div className="pointer-events-none fixed inset-x-0 bottom-3 z-30 flex justify-center">
          <button
            type="button"
            onClick={toggleZen}
            className="zen-exit rise pointer-events-auto flex h-9 items-center gap-2 rounded-full bg-inst pr-2 pl-3.5 text-[13px] font-medium text-on-inst-muted shadow-inst hover:text-on-inst"
          >
            Zen mode
            <span className="flex items-center gap-1 text-on-inst">
              Leave <Keys combo={ACTIONS.zen.shortcut!} tone="inst" />
            </span>
          </button>
        </div>
      )}

      {outlineOpen && !zen && ui && h.api && (
        <div className={`pointer-events-none fixed top-[68px] left-3 z-30 flex items-start ${narrow ? "right-3 bottom-[76px]" : dock.stacked ? "bottom-[176px]" : "bottom-[84px]"}`}>
          <OutlinePanel
            elements={[...all.values()]}
            tab={leftTab}
            onTab={setLeftTab}
            engine={engine}
            selected={ui.selected}
            canEdit={canEdit}
            onGo={(id) => {
              const api = h.api!;
              const el = api.getSceneElements().find((e) => e.id === id);
              if (!el) return;
              api.updateScene({ appState: { selectedElementIds: { [id]: true }, selectedGroupIds: {} } as never });
              api.scrollToContent([el], { animate: true, duration: 250 });
            }}
            onClose={() => { setOutlineOpen(false); refocus(); }}
          />
        </div>
      )}
      </div>

      {/* Said aloud by screen readers: the tool in hand and what is selected. */}
      <p aria-live="polite" className="sr-only">
        {ui ? announce(ui) : ""}
      </p>

      {engineFailed && (
        <div role="alert" className="fixed inset-x-0 top-16 z-40 mx-auto flex w-fit max-w-[90%] items-center gap-2 rounded-[10px] bg-inst py-1 pr-1 pl-4 text-[14px] text-on-inst shadow-inst">
          Some controls didn&apos;t start. Drawing still works; reload the page to try again.
          <IconButton tone="inst" icon="close" label="Dismiss" onPress={() => setEngineFailed(false)} />
        </div>
      )}

      <input
        ref={replaceInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          const api = h.api;
          const id = api && Object.keys(api.getAppState().selectedElementIds)[0];
          if (!file || !api || !id) return;
          replaceImage(api, id, file, generateIdForFile).catch((err: unknown) =>
            api.setToast({ message: err instanceof Error && /larger/.test(err.message) ? `${err.message}.` : "That file isn't a picture Drawlith can open.", duration: TOAST_MS.error, closable: true }),
          );
        }}
      />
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

      {dialog === "share" && <ShareDialog boardId={props.boardId} page={onBoardPage || !pages?.current ? null : { id: sceneId, title: pages.current.title }} onClose={() => setDialog(null)} />}
      {dialog === "history" && (
        <HistoryPanel
          sceneId={sceneId}
          onClose={() => setDialog(null)}
          onRestored={async () => {
            await boardSync.pull();
            h.room?.sendPullHint();
          }}
          flush={flushNow}
        />
      )}
      {dialog === "export" && h.api && <ExportDialog api={h.api} name={name} settings={() => pickAppState(h.api!.getAppState(), h.snapToGrid)} onClose={() => setDialog(null)} />}
      {naming && (
        <PromptDialog
          title={naming.shape ? "Save style" : "Save text style"}
          label="Name"
          initial={`${naming.shape ? "Style" : "Text style"} ${assetsOf("style").length + 1}`}
          submitLabel="Save"
          onSubmit={(styleName) => void putAsset({ kind: "style", name: styleName, data: naming })}
          onClose={() => setNaming(null)}
        />
      )}
      {templating && engine && (
        <PromptDialog
          title="Save as a template"
          label="Name"
          initial={templating === "board" ? name : ""}
          submitLabel="Save"
          onSubmit={(templateName) =>
            void saveTemplate(engine, templateName, templating === "board").then(
              (made) => engine.api.setToast({ message: made ? `“${made.name}” is with your templates.` : "There is nothing on this board to keep yet.", duration: TOAST_MS.info, closable: true }),
              () => engine.api.setToast({ message: "That is too much for one template. Save a part of it.", duration: TOAST_MS.warning, closable: true }),
            )
          }
          onClose={() => setTemplating(null)}
        />
      )}
      {dialog === "palette" && <PaletteDialog onPick={pickPalette} onClose={() => setDialog(null)} />}
      {dialog === "shortcuts" && <ShortcutsDialog onClose={() => setDialog(null)} />}
      {dialog === "commands" && (
        <CommandPalette
          commands={commands}
          onClose={() => setDialog(null)}
          onFind={(q) => {
            setFindQuery(q);
            setDialog("find");
          }}
        />
      )}
      {canEdit && <WordFormatting docked={!narrow && panelOn && !zen && !libraryOpen} narrow={narrow} onHide={() => showPanel(false)} />}
      <UndoNotice />
      {(dialog === "find" || dialog === "replace") && h.api && <FindBar key={`${dialog}${findQuery}`} api={h.api} engine={canEdit && engine ? engine : undefined} replace={dialog === "replace"} initial={findQuery} onClose={() => setDialog(null)} />}
      {presenting && h.api && <Presenter api={h.api} onExit={exitPresenting} />}
      {saveNotice.open && <SaveNotice status={status} onRetry={() => boardSync.reconnect()} onDownload={downloadCopy} onClose={saveNotice.close} />}
    </div>
  );
}

/** One short sentence for screen readers about the tool and the selection. */
function announce(ui: EditorUi) {
  const tool = (TOOLS as Record<string, Tool>)[ui.tool === "selection" ? "" : ui.tool];
  if (tool) return `${nameOf(tool)} tool`;
  const name = nameOfSelection(ui.selected);
  return name && `${name} selected`;
}

const UI_OPTIONS = { canvasActions: { toggleTheme: false, saveToActiveFile: false } } as const;

/** A first-board nudge in the middle of the work; it disappears with the first shape. */
function EmptyBoardHint({ narrow, tray }: { narrow: boolean; /** Away in Zen mode, where nothing else shows either. */ tray: "shown" | "hidden" | "away" }) {
  const start =
    tray === "away" ? "" : tray === "hidden" ? "The toolbar is hidden: the tab at the bottom brings it back." : narrow ? "Pick a tool below to start." : "Pick a tool from the toolbar below.";
  return (
    <div className="pointer-events-none fixed inset-0 z-10 grid place-items-center px-6">
      <div className="fade max-w-sm text-center">
        <p className="text-[20px] leading-[26px] font-semibold tracking-[-0.01em]">An empty board</p>
        <p className="mt-2 text-[15px] leading-[22px] text-muted">
          {narrow ? start : start ? `${start} Or press a key:` : "Press a key:"}
        </p>
        {!narrow && (
          <p className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[14px] text-muted">
            <span className="flex items-center gap-1.5">
              <Keys combo={TOOLS.rectangle.key} /> rectangle
            </span>
            <span className="flex items-center gap-1.5">
              <Keys combo={TOOLS.text.key} /> text
            </span>
            <span className="flex items-center gap-1.5">
              <Keys combo={TOOLS.sticky.key} /> note
            </span>
            <span className="flex items-center gap-1.5">
              <Keys combo={TOOLS.freedraw.key} /> draw
            </span>
          </p>
        )}
        <p className="mt-4 text-[13px] text-muted">You can also drop or paste images and .excalidraw files here.</p>
      </div>
    </div>
  );
}
