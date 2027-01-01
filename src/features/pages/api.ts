"use client";

import { kv, localUser } from "@/lib/local/db";
import { supabase } from "@/lib/supabase/client";

export type PageKind = "canvas" | "doc";

export interface Page {
  id: string;
  boardId: string;
  kind: PageKind;
  title: string;
  parentId: string | null;
  position: number;
  deletedAt: string | null;
  /** Set for a drawing that lives inside a document; such pages are not listed in the tree. */
  embeddedIn: string | null;
  updatedAt: string;
}

export interface BoardPages {
  boardId: string;
  /** Null when only some pages were shared with you, not the board. */
  board: { name: string; folderId: string | null } | null;
  pages: Page[];
}

type Row = {
  id: string;
  board_id: string | null;
  kind: string;
  title: string;
  parent_page_id: string | null;
  position: number;
  deleted_at: string | null;
  embedded_in: string | null;
  updated_at: string;
  name: string;
  folder_id: string | null;
};

/** The board's own page sorts first (finite, so it survives JSON in the offline cache). */
export const BOARD_POSITION = -1e12;

const COLUMNS = "id, board_id, kind, title, parent_page_id, position, deleted_at, embedded_in, updated_at, name, folder_id";

const toPage = (r: Row): Page => ({
  id: r.id,
  boardId: r.board_id ?? r.id,
  kind: r.kind as PageKind,
  title: r.title,
  // The board's own page is always first and top-level.
  parentId: r.board_id ? r.parent_page_id : null,
  position: r.board_id ? r.position : BOARD_POSITION,
  deletedAt: r.deleted_at,
  embeddedIn: r.embedded_in,
  updatedAt: r.updated_at,
});

function check<T extends { error: { message: string; code?: string } | null }>(r: T) {
  if (r.error) throw r.error;
  return r;
}

/** The pages this device last saw. */
export const keptPages = (boardId: string) => kv.get<BoardPages>(`pages:${boardId}`);

/** Every page of a board you can see, including the trashed ones, from the server. Kept for offline use. */
export async function fetchPages(boardId: string): Promise<BoardPages> {
  const user = localUser();
  const { data, error } = await supabase()
    .from("scenes")
    .select(COLUMNS)
    .or(`id.eq.${boardId},board_id.eq.${boardId}`);
  if (error) throw error;
  const rows = (data ?? []) as Row[];
  const boardRow = rows.find((r) => r.id === boardId);
  const result: BoardPages = {
    boardId,
    board: boardRow ? { name: boardRow.name, folderId: boardRow.folder_id } : null,
    pages: rows.map(toPage).sort((a, b) => a.position - b.position),
  };
  // Not what a page's own id finds, nor an answer that comes after someone else signed in.
  if (rows.length && !boardRow?.board_id && localUser() === user) await kv.set(`pages:${boardId}`, result);
  return result;
}

/** From the server, or as this device last saw them. */
export async function loadPages(boardId: string): Promise<BoardPages> {
  try {
    return await fetchPages(boardId);
  } catch (e) {
    const cached = await keptPages(boardId);
    if (cached) return cached;
    throw e;
  }
}

export async function createPage(boardId: string, kind: PageKind, opts: { title?: string; parentId?: string | null; position?: number; embeddedIn?: string } = {}) {
  const id = crypto.randomUUID();
  check(
    await supabase().rpc("create_page", {
      p_board: boardId,
      p_kind: kind,
      p_title: opts.title,
      p_parent: opts.parentId ?? undefined,
      p_position: opts.position,
      p_id: id,
      p_embedded_in: opts.embeddedIn,
    }),
  );
  return id;
}

export async function renamePage(id: string, title: string) {
  check(await supabase().rpc("update_page", { p_page: id, p_title: title.trim().slice(0, 200) || "Untitled" }));
}

export async function movePage(id: string, parentId: string | null, position: number) {
  check(await supabase().rpc("update_page", { p_page: id, p_parent: parentId ?? undefined, p_position: position, p_move: true }));
}

export async function trashPage(id: string) {
  check(await supabase().rpc("trash_page", { p_page: id }));
}

export async function restorePage(id: string) {
  check(await supabase().rpc("restore_page", { p_page: id }));
}

/** Permanently delete (owner only): files first, so nothing is left orphaned in storage. */
export async function deletePageForever(id: string) {
  const sb = supabase();
  const { data } = await sb.storage.from("scenes").list(id, { limit: 1000 });
  if (data?.length) await sb.storage.from("scenes").remove(data.map((f) => `${id}/${f.name}`));
  check(await sb.from("scenes").delete().eq("id", id));
}

// ---------------------------------------------------------------------------
// The tree, in reading order.

export interface PageNode {
  page: Page;
  depth: number;
  children: PageNode[];
}

/** Live, listed pages as a tree; children whose parent is gone are shown at the top level. */
export function pageTree(pages: Page[]): PageNode[] {
  const live = pages.filter((p) => !p.deletedAt && !p.embeddedIn);
  const ids = new Set(live.map((p) => p.id));
  const byParent = new Map<string | null, Page[]>();
  for (const p of live) {
    const parent = p.parentId && ids.has(p.parentId) ? p.parentId : null;
    byParent.set(parent, [...(byParent.get(parent) ?? []), p]);
  }
  const build = (parent: string | null, depth: number): PageNode[] =>
    (byParent.get(parent) ?? [])
      // Equal positions (two pages made at once) still sort the same way everywhere.
      .sort(byPosition)
      .map((page) => ({ page, depth, children: build(page.id, depth + 1) }));
  return build(null, 0);
}

export const byPosition = (a: Page, b: Page) => a.position - b.position || a.id.localeCompare(b.id);

export function flattenTree(nodes: PageNode[]): PageNode[] {
  return nodes.flatMap((n) => [n, ...flattenTree(n.children)]);
}

/** A position between two siblings (either may be missing). */
export function between(before: number | undefined, after: number | undefined) {
  // Nothing goes before the board's own page.
  const a = before === undefined || before <= BOARD_POSITION ? undefined : before;
  const b = after === undefined || after <= BOARD_POSITION ? undefined : after;
  if (a === undefined && b === undefined) return 1;
  if (a === undefined) return b! - 1;
  if (b === undefined) return a + 1;
  return (a + b) / 2;
}

/** Pages opened recently on this device, most recent first. */
async function recentPages(boardId: string) {
  return (await kv.get<string[]>(`recent-pages:${boardId}`)) ?? [];
}

export async function markOpened(boardId: string, pageId: string) {
  const list = await recentPages(boardId);
  await kv.set(`recent-pages:${boardId}`, [pageId, ...list.filter((id) => id !== pageId)].slice(0, 20));
}

export const pageHref = (boardId: string, pageId: string) => (pageId === boardId ? `/board?id=${boardId}` : `/board?id=${boardId}&page=${pageId}`);
