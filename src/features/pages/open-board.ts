"use client";

import type { BoardEditorProps, SceneRole } from "@/features/editor/board-editor";
import { fetchHome, openHome } from "@/features/editor/home-view";
import type { CanvasView } from "@/features/editor/start-view";
import { kv, localUser, sceneStore } from "@/lib/local/db";
import { madeHere } from "@/lib/new-board";
import { supabase } from "@/lib/supabase/client";
import { BOARD_POSITION, fetchPages, keptPages, type BoardPages } from "./api";

type PageProps = Omit<BoardEditorProps, "me" | "boardId">;
export type Resolved =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "offline-unknown" }
  | { kind: "ready"; props: PageProps; doc?: boolean };

type CachedMeta = { role: SceneRole; name: string; folderId: string | null; appState: Record<string, unknown>; doc?: boolean };

/** A board that exists only as itself: one canvas page. */
const single = (boardId: string, name: string, folderId: string | null): BoardPages => ({
  boardId,
  board: { name, folderId },
  pages: [
    { id: boardId, boardId, kind: "canvas", title: "Canvas", parentId: null, position: BOARD_POSITION, deletedAt: null, embeddedIn: null, updatedAt: new Date().toISOString() },
  ],
});

const keptMeta = (id: string) => kv.get<CachedMeta>(`meta:${id}`);

/** What the server says of one page to whoever is signed in. Throws when it can't be asked. */
async function fetchPage(id: string) {
  const sb = supabase();
  const user = localUser();
  const [{ data: role, error: roleErr }, { data: row, error: rowErr }, home] = await Promise.all([
    sb.rpc("scene_role", { p_scene: id }),
    sb.from("scenes").select("name, folder_id, app_state, kind").eq("id", id).maybeSingle(),
    fetchHome(id),
  ]);
  if (roleErr ?? rowErr) throw roleErr ?? rowErr;
  if (!role || !row) {
    // Gone, or no longer shared with you: it doesn't open from this device's copy either. Edits not sent yet stay stored.
    if (localUser() === user) await Promise.all([kv.set(`meta:${id}`, undefined), kv.set(`pages:${id}`, undefined)]);
    return null;
  }
  const meta: CachedMeta = { role: role as SceneRole, name: row.name, folderId: row.folder_id, appState: (row.app_state ?? {}) as Record<string, unknown>, doc: row.kind === "doc" };
  if (localUser() === user) await kv.set(`meta:${id}`, meta);
  return { meta, home };
}

/** The board and the page shown in it ask about the same page: one question, answered once. */
const asking = new Map<string, ReturnType<typeof fetchPage>>();
export function askPage(id: string) {
  const key = `${localUser()}:${id}`;
  let answer = asking.get(key);
  if (!answer) {
    answer = fetchPage(id);
    asking.set(key, answer);
    const forget = () => void setTimeout(() => asking.delete(key), 2000);
    answer.then(forget, forget);
  }
  return answer;
}

/** Made on this device and never sent, or about to be: there is nothing to ask the server. */
async function unsent(id: string, wantsNew: boolean, folderId: string | null) {
  const local = await sceneStore.load(id);
  if (local) return local.createdRemotely ? null : { name: local.name, folderId: local.folderId };
  return wantsNew && madeHere(id) ? { name: "Untitled", folderId } : null;
}

export type BoardState =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "offline-unknown" }
  | { kind: "ready"; pages: BoardPages; linkedPage: string | null; boardRole: SceneRole | null };

/**
 * Which board a link points at, and its pages. The link may name the board or one of its pages.
 * Your own board opens from this device's copy while the server is asked. One that is someone else's waits
 * for the answer: only the server knows whether you still may see or change it.
 */
export async function resolveBoard(id: string, wantsNew: boolean, folderParam: string | null, show: (s: BoardState) => void) {
  const fresh = (name: string, folderId: string | null): BoardState => ({ kind: "ready", pages: single(id, name, folderId), linkedPage: id, boardRole: "owner" });
  const mine = await unsent(id, wantsNew, folderParam);
  if (mine) return show(fresh(mine.name, mine.folderId));
  const [pages, meta] = await Promise.all([keptPages(id), keptMeta(id)]);
  const kept: BoardState | null = pages ? { kind: "ready", pages, linkedPage: null, boardRole: meta?.role ?? null } : null;
  if (kept && meta?.role === "owner") show(kept);
  try {
    const [found, page] = await Promise.all([fetchPages(id), askPage(id)]);
    const self = found.pages.find((p) => p.id === id);
    if (!self || !page) return show(wantsNew ? fresh("Untitled", folderParam) : { kind: "missing" });
    if (self.boardId === id) return show({ kind: "ready", pages: found, linkedPage: null, boardRole: page.meta.role });
    const [whole, board] = await Promise.all([fetchPages(self.boardId), askPage(self.boardId)]);
    show({ kind: "ready", pages: whole, linkedPage: id, boardRole: board?.meta.role ?? null });
  } catch {
    // Offline: what this device knew last time.
    if (kept) show(kept);
    else if (meta) show({ kind: "ready", pages: single(id, meta.name, meta.folderId), linkedPage: id, boardRole: meta.role });
    else show(wantsNew ? fresh("Untitled", folderParam) : { kind: "offline-unknown" });
  }
}

/** One page of it, by the same rule. */
export async function resolvePage(sceneId: string, wantsNew: boolean, folderParam: string | null, show: (s: Resolved) => void) {
  const fresh = (name: string, folderId: string | null): Resolved => ({ kind: "ready", props: { sceneId, role: "owner", isNew: true, initialName: name, folderId } });
  const known = (meta: CachedMeta, remoteHome?: CanvasView | null): Resolved => ({
    kind: "ready",
    doc: meta.doc,
    props: { sceneId, role: meta.role, isNew: false, initialName: meta.name, folderId: meta.folderId, remoteAppState: meta.appState, remoteHome },
  });
  const mine = await unsent(sceneId, wantsNew, folderParam);
  if (mine) return show(fresh(mine.name, mine.folderId));
  const kept = await keptMeta(sceneId);
  const early = kept?.role === "owner";
  if (early) show(known(kept));
  try {
    const page = await askPage(sceneId);
    if (!page) return show(wantsNew ? fresh("Untitled", folderParam) : { kind: "missing" });
    // The board is up already, with the Home View this device had: keep the server's for the next time.
    if (early) void openHome(sceneId, page.home);
    show(known(page.meta, page.home));
  } catch {
    if (kept) show(known(kept));
    else show(wantsNew ? fresh("Untitled", folderParam) : { kind: "offline-unknown" });
  }
}
