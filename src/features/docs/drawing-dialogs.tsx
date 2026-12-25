"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { BoardEditorProps, SceneRole } from "@/features/editor/board-editor";
import { fetchHome } from "@/features/editor/home-view";
import { createPage, type Page } from "@/features/pages/api";
import { supabase } from "@/lib/supabase/client";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Icon } from "@/ui/icons";
import { framesOf, resumeWatchers, suspendWatchers } from "./drawing-source";

const BoardEditor = dynamic(() => import("@/features/editor/board-editor"), {
  ssr: false,
  loading: () => <div aria-busy="true" className="fixed inset-0 bg-paper" />,
});

/** Choose what goes in a drawing block: a new drawing for this document, or a canvas of the board. */
export function DrawingPicker({
  boardId,
  docId,
  docTitle,
  canvases,
  onPick,
  onClose,
}: {
  boardId: string;
  docId: string;
  docTitle: string;
  canvases: Page[];
  onPick(pageId: string, frameId?: string): void;
  onClose(): void;
}) {
  /** The canvas chosen, when it has frames to choose from. */
  const [chosen, setChosen] = useState<{ page: Page; frames: { id: string; name: string }[] } | null>(null);
  const choose = async (page: Page) => {
    const frames = await framesOf(page.id).catch(() => []);
    if (frames.length) setChosen({ page, frames });
    else onPick(page.id);
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    setBusy(true);
    try {
      onPick(await createPage(boardId, "canvas", { title: `Drawing in ${docTitle || "Untitled"}`.slice(0, 200), embeddedIn: docId }));
    } catch {
      setError("A new drawing needs a connection. Try again when you're online.");
      setBusy(false);
    }
  };
  if (chosen)
    return (
      <Dialog title={`What to show of “${chosen.page.title}”`} description="It stays live: change it on the canvas and it changes here." onClose={onClose}>
        <ul className="max-h-80 overflow-auto rounded-[10px] border border-rule">
          {[{ id: undefined, name: "The whole canvas" }, ...chosen.frames].map((f) => (
            <li key={f.id ?? "all"} className="border-b border-rule last:border-0">
              <button type="button" onClick={() => onPick(chosen.page.id, f.id)} className="flex h-11 w-full items-center gap-2.5 px-3 text-left text-[14px] hover:bg-paper-2">
                <Icon name={f.id ? "frame" : "canvasPage"} size={16} className="text-muted" />
                <span className="truncate">{f.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <Button className="mt-4" variant="quiet" size="sm" onClick={() => setChosen(null)}>
          Back
        </Button>
      </Dialog>
    );
  return (
    <Dialog title="Add a drawing" description="Draw here, or show one of this board's canvases or a frame of it. A linked canvas stays one page: change it anywhere and it changes everywhere." onClose={onClose}>
      <button
        type="button"
        disabled={busy}
        onClick={create}
        className="flex w-full items-center gap-3 rounded-[10px] border border-rule p-3 text-left hover:border-ink disabled:opacity-60"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-[8px] bg-ink text-paper">
          <Icon name="draw" size={20} />
        </span>
        <span>
          <span className="block text-[15px] font-semibold">{busy ? "Making a drawing…" : "New drawing"}</span>
          <span className="block text-[13px] text-muted">Belongs to this document</span>
        </span>
      </button>
      {canvases.length > 0 && (
        <>
          <h3 className="mt-5 mb-2 text-[13px] font-semibold">Link a canvas from this board</h3>
          <ul className="max-h-64 overflow-auto rounded-[10px] border border-rule">
            {canvases.map((c) => (
              <li key={c.id} className="border-b border-rule last:border-0">
                <button type="button" onClick={() => void choose(c)} className="flex h-11 w-full items-center gap-2.5 px-3 text-left text-[14px] hover:bg-paper-2">
                  <Icon name="canvasPage" size={16} className="text-muted" />
                  <span className="truncate">{c.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && (
        <p role="alert" className="mt-4 text-[13px] text-danger">
          {error}
        </p>
      )}
    </Dialog>
  );
}

/** The full canvas editor over the document, for one drawing. */
export function CanvasOverlay({
  pageId,
  boardId,
  docTitle,
  me,
  onClose,
}: {
  pageId: string;
  boardId: string;
  docTitle: string;
  me: BoardEditorProps["me"];
  onClose(): void;
}) {
  const [props, setProps] = useState<Omit<BoardEditorProps, "me" | "boardId"> | "missing" | null>(null);
  useEffect(() => {
    // The editor opens the page's live channels; the preview blocks step aside meanwhile.
    suspendWatchers();
    let alive = true;
    const sb = supabase();
    void Promise.all([sb.rpc("scene_role", { p_scene: pageId }), sb.from("scenes").select("title, app_state").eq("id", pageId).maybeSingle(), fetchHome(pageId)]).then(
      ([{ data: role }, { data: row }, remoteHome]) => {
        if (!alive) return;
        if (!role || !row) return setProps("missing");
        setProps({ sceneId: pageId, role: role as SceneRole, isNew: false, initialName: row.title, folderId: null, remoteAppState: (row.app_state ?? {}) as Record<string, unknown>, remoteHome });
      },
      () => alive && setProps("missing"),
    );
    return () => {
      alive = false;
      void resumeWatchers();
    };
  }, [pageId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Escape is the canvas's own (deselect, leave text); closing is the button.
      if (e.key === "Escape" && props === "missing") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props, onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Edit drawing" className="fixed inset-0 z-50 bg-paper">
      {props === "missing" ? (
        <div className="grid h-full place-items-center p-6 text-center">
          <div>
            <p className="text-[15px]">This drawing can&apos;t be opened. It may have been deleted, or you&apos;re offline.</p>
            <Button className="mt-4" onClick={onClose}>
              Back to {docTitle || "the document"}
            </Button>
          </div>
        </div>
      ) : props ? (
        <BoardEditor {...props} boardId={boardId} me={me} exit={{ label: `Back to ${docTitle || "the document"}`, run: onClose }} />
      ) : (
        <div aria-busy="true" className="h-full bg-paper" />
      )}
    </div>
  );
}
