"use client";

import "katex/dist/katex.min.css";
import "./doc.css";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import DragHandle from "@tiptap/extension-drag-handle-react";
import TableOfContents, { type TableOfContentDataItem } from "@tiptap/extension-table-of-contents";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SceneRole } from "@/features/editor/board-editor";
import { BoardActions, BoardChip } from "@/features/editor/chrome/corners";
import { ACTIONS } from "@/features/editor/chrome/actions";
import { DOC_KEYS } from "@/features/editor/chrome/shortcuts";
import { ShortcutsDialog } from "@/features/editor/chrome/shortcuts-dialog";
import { SaveNotice, useSaveNotice } from "@/features/editor/save-notice";
import { HistoryPanel } from "@/features/editor/history-panel";
import { ShareDialog } from "@/features/editor/share-dialog";
import { PageSwitch } from "@/features/pages/page-navigator";
import { usePages } from "@/features/pages/pages-context";
import type { Workspace } from "@/features/scenes/api";
import { colorFor, type Peer } from "@/features/sync/realtime";
import type { SyncStatus } from "@/features/sync/scene-sync";
import { boardPalette, readPalette } from "@/features/editor/palette";
import { kv, sceneStore } from "@/lib/local/db";
import { supabase } from "@/lib/supabase/client";
import { download } from "@/lib/download";
import { useMedia } from "@/lib/use-media";
import { useTheme } from "@/lib/theme";
import { IconButton } from "@/ui/button";
import type { MenuEntry } from "@/ui/menu";
import { PromptDialog } from "@/ui/prompt-dialog";
import { DocSync } from "./doc-sync";
import { CanvasOverlay, DrawingPicker } from "./drawing-dialogs";
import { exportDocument } from "./doc-export";
import { uploadDocImage } from "./doc-image";
import { blockItems, FindReplace, type BlockItem } from "./extensions";
import { contentExtensions } from "./schema";
import { FindBar } from "./find-bar";
import { FormatMenu, TableMenu } from "./format-menu";
import { previewVersion, restoreVersion } from "./versions";
import { slashCommand } from "./slash-menu";

export interface DocEditorProps {
  pageId: string;
  boardId: string;
  role: SceneRole;
  me: { userId: string; name: string; isGuest: boolean };
}

type Dialog = null | "share" | "history" | "find" | "drawing" | "shortcuts";
type MathEdit = { kind: "block" | "inline"; initial: string; apply(latex: string): void } | null;

export default function DocEditor({ pageId, boardId, role, me }: DocEditorProps) {
  const canEdit = role !== "viewer";
  const pages = usePages();
  const router = useRouter();
  const [theme, setTheme] = useTheme();
  const narrow = useMedia("(max-width: 899px)");
  const wide = useMedia("(min-width: 1320px)");
  const [status, setStatus] = useState<SyncStatus>({ kind: "loading" });
  const saveNotice = useSaveNotice(status);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [ready, setReady] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [math, setMath] = useState<MathEdit>(null);
  const [toc, setToc] = useState<TableOfContentDataItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [folderName, setFolderName] = useState<string | null>(null);
  const [sessionId] = useState(() => crypto.randomUUID());
  // The editor, for callbacks that the editor and the sync engine hold on to (read lazily).
  const [live] = useState(() => {
    let current: Editor | null = null;
    return { set: (e: Editor | null) => void (current = e), get: () => current };
  });

  const make = () =>
    new DocSync({
      pageId,
      userId: me.userId,
      canEdit,
      me: { sessionId, userId: me.userId, name: me.name, color: colorFor(me.userId) },
      text: () => live.get()?.getText({ blockSeparator: "\n" }) ?? "",
      onStatus: setStatus,
      onPeers: setPeers,
    });
  const syncKey = `${pageId}|${me.userId}|${me.name}|${canEdit}`;
  const [held, setHeld] = useState(() => ({ key: syncKey, sync: make() }));
  if (held.key !== syncKey) setHeld({ key: syncKey, sync: make() });
  const sync = held.sync;
  useEffect(() => {
    // React may run this again for the same page (Strict Mode, or a page hidden and shown again):
    // a closed sync can't reopen, so the page gets a new one.
    if (sync.isClosed) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- a one-time swap of a closed instance, not derived state
      setHeld((h) => (h.sync === sync ? { key: h.key, sync: make() } : h));
      setReady(false);
      return;
    }
    let alive = true;
    void sync.open().then(() => alive && setReady(true));
    return () => {
      alive = false;
      void sync.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- make() only reads what syncKey names
  }, [sync]);

  // Leaving with unsent changes: the browser asks first.
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (sync.unsynced) e.preventDefault();
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [sync]);

  const folderId = pages?.board?.folderId ?? null;
  useEffect(() => {
    if (!folderId || me.isGuest) return;
    void kv.get<Workspace>("workspace").then((w) => setFolderName(w?.folders.find((f) => f.id === folderId)?.name ?? null));
  }, [folderId, me.isGuest]);

  const pickImage = useCallback(() => document.getElementById("doc-image-input")?.click(), []);
  const editMath = useCallback((kind: "block" | "inline", apply: (latex: string) => void, initial = "") => setMath({ kind, initial, apply }), []);
  const [editing, setEditing] = useState<string | null>(null);
  const items = useMemo<BlockItem[]>(
    () => blockItems({ pickImage, editMath: (k, run) => editMath(k, run), insertDrawing: canEdit ? () => setDialog("drawing") : undefined }),
    [pickImage, editMath, canEdit],
  );

  // The board's palette is this document's too. A drawing opened over it has its own meanwhile.
  useEffect(() => {
    if (editing) return;
    let alive = true;
    const take = (settings: unknown) => alive && boardPalette.set(readPalette((settings as { palette?: unknown } | null)?.palette));
    void (async () => {
      take((await sceneStore.load(boardId))?.appState);
      const { data } = await supabase().from("scenes").select("app_state").eq("id", boardId).maybeSingle();
      if (data) take(data.app_state);
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, [boardId, editing]);

  const editor = useEditor(
    {
      immediatelyRender: false,
      editable: canEdit,
      editorProps: { attributes: { class: "doc-prose", "aria-label": "Document" } },
      extensions: ready
        ? [
            ...contentExtensions({
              blockOptions: {
                onClick: (node, pos) =>
                  editMath("block", (latex) => live.get()?.chain().setNodeSelection(pos).updateBlockMath({ latex }).focus().run(), node.attrs.latex),
              },
              inlineOptions: {
                onClick: (node, pos) =>
                  editMath("inline", (latex) => live.get()?.chain().setNodeSelection(pos).updateInlineMath({ latex }).focus().run(), node.attrs.latex),
              },
            }, { docId: pageId, canEdit, onEdit: setEditing, onOpenPage: (id) => pages?.open(id) }),
            TableOfContents.configure({ onUpdate: (anchors) => setToc(anchors) }),
            Placeholder.configure({
              placeholder: ({ node }) => (node.type.name === "heading" ? `Heading ${node.attrs.level}` : canEdit ? "Write, or press / for blocks" : ""),
            }),
            FindReplace,
            slashCommand(() => items),
            Collaboration.configure({ document: sync.doc }),
            CollaborationCaret.configure({
              provider: { awareness: sync.awareness },
              user: { name: me.name, color: colorFor(me.userId), sessionId },
            }),
          ]
        : [StarterKit.configure({ undoRedo: false })],
    },
    [ready],
  );
  useEffect(() => live.set(editor), [live, editor]);

  const insertImages = useCallback(
    async (files: File[]) => {
      if (!editor) return;
      setError(null);
      for (const file of files.filter((f) => f.type.startsWith("image/"))) {
        try {
          const path = await uploadDocImage(pageId, file);
          editor.chain().focus().setImage({ src: "", alt: file.name.replace(/\.[^.]+$/, "") }).updateAttributes("image", { path }).run();
        } catch {
          setError("That image couldn't be added. Images need a connection, and must be under 25 MB.");
        }
      }
    },
    [editor, pageId],
  );

  // Pasted and dropped pictures are uploaded like picked ones.
  useEffect(() => {
    if (!editor || !canEdit) return;
    const dom = editor.view.dom;
    const take = (e: ClipboardEvent | DragEvent, list: FileList | undefined | null) => {
      const files = [...(list ?? [])].filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      void insertImages(files);
    };
    const onPaste = (e: ClipboardEvent) => take(e, e.clipboardData?.files);
    const onDrop = (e: DragEvent) => take(e, e.dataTransfer?.files);
    dom.addEventListener("paste", onPaste);
    dom.addEventListener("drop", onDrop);
    return () => {
      dom.removeEventListener("paste", onPaste);
      dom.removeEventListener("drop", onDrop);
    };
  }, [editor, canEdit, insertImages]);

  const title = pages?.current?.title ?? "";
  const save = useCallback(async () => {
    if (!editor) return;
    setError(null);
    const { blob, missing } = await exportDocument(editor.getHTML(), title || "Untitled");
    download(blob, `${title || "document"}.html`);
    if (missing) setError(`Your file is saved, but ${missing === 1 ? "one picture or drawing" : `${missing} pictures or drawings`} couldn't be included. Try again when you are online.`);
  }, [editor, title]);

  // Ctrl+F finds (and replaces) within the document.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (editing) return; // The canvas editor over the document has its own keys.
      if (mod && !e.altKey && (e.key.toLowerCase() === "f" || (e.key.toLowerCase() === "h" && canEdit))) {
        e.preventDefault();
        setDialog("find");
      } else if (mod && !e.altKey && !e.shiftKey && e.key === "/") {
        e.preventDefault();
        setDialog("shortcuts");
      } else if (e.key === "?" && !(e.target as HTMLElement | null)?.closest("input, textarea, select, dialog, [data-select], [contenteditable=true]")) {
        e.preventDefault();
        setDialog("shortcuts");
      } else if (mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        void save();
      } else if (e.key === "F2" && canEdit && !mod && !e.altKey) {
        // F2 renames the page, as everywhere else: straight into its title, name selected.
        const t = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Page title"]');
        if (!t) return;
        e.preventDefault();
        t.focus();
        t.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canEdit, editing, save]);

  const menu: MenuEntry[] = [
    { ...ACTIONS.pages, id: "pages" },
    { ...ACTIONS.find, id: "find", label: canEdit ? ACTIONS.replace.label : "Find" },
    { ...ACTIONS.export, id: "export", label: "Export as HTML" },
    "separator",
    { id: "theme", label: "Dark theme", icon: "moon", checked: theme === "dark" },
    { ...ACTIONS.shortcuts, id: "shortcuts" },
    { ...ACTIONS.settings, id: "settings" },
    ...(me.isGuest ? [] : (["separator", { id: "boards", label: "All boards", icon: "boards" }] as MenuEntry[])),
  ];
  const onMenu = (id: string) => {
    if (id === "find") setDialog("find");
    else if (id === "pages") pages?.setNavigatorOpen(true);
    else if (id === "export") void save();
    else if (id === "shortcuts") setDialog("shortcuts");
    else if (id === "settings") router.push("/settings");
    else if (id === "theme") setTheme(theme === "dark" ? "light" : "dark");
    else if (id === "boards") router.push(folderId ? `/?folder=${folderId}` : "/");
  };

  const flush = useCallback(() => sync.flush(), [sync]);
  const docHistory = useMemo(
    () => ({ preview: (id: string) => previewVersion(id), restore: (id: string) => restoreVersion(id, live.get()!) }),
    [live],
  );
  // Enter in the title can come before the document is ready; it then goes on to the text once it is.
  // Tiptap's focus waits a frame; the view takes focus at once so the next keystroke lands in the text.
  const wantsFocus = useRef(false);
  const focusText = useCallback(() => {
    if (!editor || !ready || editor.isDestroyed) return void (wantsFocus.current = true);
    editor.view.focus();
    editor.chain().focus("start").run();
  }, [editor, ready]);
  useEffect(() => {
    if (!wantsFocus.current || !editor || !ready) return;
    wantsFocus.current = false;
    focusText();
  }, [editor, ready, focusText]);
  const words = useEditorState({ editor, selector: (s) => (s.editor && !s.editor.isDestroyed && s.editor.schema ? s.editor.getText().split(/\s+/).filter(Boolean).length : 0) }) ?? 0;

  return (
    <div className="min-h-dvh bg-table">
      <div className="pointer-events-none fixed inset-x-2 top-2 z-30 flex items-start justify-between gap-2 sm:inset-x-3 sm:top-3">
        <BoardChip
          name={pages?.board?.name ?? ""}
          folder={folderId && folderName ? { id: folderId, name: folderName } : null}
          page={<PageSwitch narrow={narrow} />}
          canRename={false}
          onRename={() => {}}
          showBack={!me.isGuest}
          narrow={narrow}
        />
        <BoardActions
          status={status}
          onStatus={saveNotice.toggle}
          peers={peers}
          narrow={narrow}
          onShare={role === "owner" ? () => setDialog("share") : undefined}
          onHistory={canEdit && !me.isGuest ? () => setDialog("history") : undefined}
          menu={menu}
          onMenu={onMenu}
        />
      </div>

      {saveNotice.open && (
        <SaveNotice
          status={status}
          onRetry={() => sync.retry()}
          onDownload={() => void save()}
          onClose={saveNotice.close}
        />
      )}
      {dialog === "find" && editor && <FindBar editor={editor} canReplace={canEdit} onClose={() => setDialog(null)} />}

      <div className="mx-auto flex max-w-[1240px] justify-center gap-10 px-0 pt-20 pb-24 sm:px-6">
        <main className="doc-sheet w-full max-w-[820px] rounded-none px-6 pt-14 pb-32 sm:rounded-[14px] sm:px-16 lg:px-[84px]">
          <PageTitle
            title={title}
            canEdit={!!pages?.canEdit && canEdit}
            onRename={(t) => void pages?.rename(pageId, t)}
            onEnter={focusText}
          />
          {editor && ready ? (
            <>
              <EditorContent editor={editor} />
              {canEdit && (
                <>
                  <DragHandle editor={editor} className="doc-drag-handle">
                    <span aria-hidden="true" className="grid h-6 w-5 -translate-x-2 place-items-center rounded-[5px] text-muted hover:bg-paper-2 hover:text-ink">
                      <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor">
                        {[3, 8, 13].flatMap((y) => [<circle key={`a${y}`} cx="2.5" cy={y} r="1.4" />, <circle key={`b${y}`} cx="7.5" cy={y} r="1.4" />])}
                      </svg>
                    </span>
                  </DragHandle>
                  <FormatMenu editor={editor} />
                  <TableMenu editor={editor} />
                </>
              )}
            </>
          ) : (
            <div aria-busy="true" className="space-y-3 pt-2">
              {[92, 100, 76, 88].map((w) => (
                <div key={w} className="h-4 animate-pulse rounded bg-paper-2" style={{ width: `${w}%` }} />
              ))}
            </div>
          )}
          {error && (
            <div role="alert" className="mt-6 flex items-center gap-2 text-[14px] text-danger">
              {error}
              <IconButton icon="close" label="Dismiss" size={28} onPress={() => setError(null)} />
            </div>
          )}
        </main>

        {wide && toc.length > 1 && (
          <nav aria-label="On this page" className="sticky top-24 hidden h-fit w-56 shrink-0 pt-14 xl:block">
            <p className="mb-2 text-[13px] font-semibold text-muted">On this page</p>
            <ul className="space-y-0.5 border-l border-rule-strong">
              {toc.map((a) => (
                <li key={a.id}>
                  <a
                    href={`#${a.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      (a.dom as HTMLElement).scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className={`-ml-px block truncate border-l-2 py-1 text-[13.5px] ${a.isActive ? "border-ink font-medium text-ink" : "border-transparent text-muted hover:text-ink"}`}
                    style={{ paddingLeft: 10 + (a.level - 1) * 12 }}
                  >
                    {a.textContent || "Untitled heading"}
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-5 text-[13px] text-muted">{words === 1 ? "1 word" : `${words.toLocaleString()} words`}</p>
          </nav>
        )}
      </div>

      <input
        id="doc-image-input"
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          void insertImages(files);
        }}
      />

      {math && (
        <PromptDialog
          title={math.initial ? "Edit equation" : math.kind === "block" ? "Add an equation" : "Add an inline equation"}
          label="LaTeX"
          initial={math.initial}
          submitLabel={math.initial ? "Save" : "Add"}
          onSubmit={(v) => {
            if (v.trim()) math.apply(v.trim());
            setMath(null);
          }}
          onClose={() => setMath(null)}
        />
      )}
      {dialog === "drawing" && editor && pages && (
        <DrawingPicker
          boardId={boardId}
          docId={pageId}
          docTitle={title}
          canvases={pages.pages.filter((p) => p.kind === "canvas" && !p.deletedAt && !p.embeddedIn)}
          onPick={(id, frameId) => {
            setDialog(null);
            editor.chain().focus().insertDrawing(id, frameId).run();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {editing && <CanvasOverlay pageId={editing} boardId={boardId} docTitle={title} me={me} onClose={() => setEditing(null)} />}
      {dialog === "shortcuts" && <ShortcutsDialog keys={DOC_KEYS} onClose={() => setDialog(null)} />}
      {dialog === "share" && <ShareDialog boardId={boardId} page={{ id: pageId, title }} onClose={() => setDialog(null)} />}
      {dialog === "history" && (
        <HistoryPanel sceneId={pageId} doc={docHistory} flush={flush} onRestored={async () => {}} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

/** The page's name, as the document's title. Enter goes on to the text. */
function PageTitle({ title, canEdit, onRename, onEnter }: { title: string; canEdit: boolean; onRename(t: string): void; onEnter(): void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const cls = "doc-title block w-full resize-none bg-transparent text-[40px] text-ink sm:text-[46px] [field-sizing:content] placeholder:text-muted/60";
  if (!canEdit) return <h1 className={`${cls} mb-8`}>{title}</h1>;
  return (
    <textarea
      aria-label="Page title"
      rows={1}
      value={draft ?? title}
      placeholder="Untitled"
      maxLength={200}
      onFocus={() => setDraft(title)}
      onChange={(e) => setDraft(e.target.value.replace(/\n/g, ""))}
      onBlur={() => {
        if (!cancelled.current && draft !== null && draft.trim() && draft.trim() !== title) onRename(draft.trim());
        cancelled.current = false;
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          // Leave the name as it was.
          e.preventDefault();
          e.stopPropagation();
          cancelled.current = true;
          e.currentTarget.blur();
          return;
        }
        if (e.key === "Enter" || (e.key === "ArrowDown" && e.currentTarget.selectionStart === e.currentTarget.value.length)) {
          e.preventDefault();
          e.currentTarget.blur();
          onEnter();
        }
      }}
      className={`${cls} mb-8`}
    />
  );
}
