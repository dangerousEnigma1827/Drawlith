"use client";

import { kv, localUser, sceneStore } from "@/lib/local/db";
import { supabase } from "@/lib/supabase/client";

export interface SceneItem {
  id: string;
  name: string;
  folderId: string | null;
  ownerId: string;
  updatedAt: string;
  createdAt: string;
  deletedAt?: string | null;
  /** Exists only on this device so far. */
  localOnly?: boolean;
  role?: "owner" | "editor" | "viewer";
}

export interface FolderItem {
  id: string;
  name: string;
  parentId: string | null;
  deletedAt?: string | null;
}

export interface Workspace {
  folders: FolderItem[];
  scenes: SceneItem[];
  shared: SceneItem[];
  /** True when served from the device cache because the server was unreachable. */
  offline: boolean;
}

const CACHE_KEY = "workspace";
const BUCKET = "scenes";

type SceneRow = {
  id: string;
  name: string;
  folder_id: string | null;
  owner_id: string;
  updated_at: string;
  created_at: string;
  deleted_at?: string | null;
};

const toScene = (r: SceneRow): SceneItem => ({
  id: r.id,
  name: r.name,
  folderId: r.folder_id,
  ownerId: r.owner_id,
  updatedAt: r.updated_at,
  createdAt: r.created_at,
  deletedAt: r.deleted_at ?? null,
});

/** Boards made here that the server hasn't seen, besides those it listed. */
async function localOnlyScenes(userId: string, listed: readonly SceneItem[]): Promise<SceneItem[]> {
  const others = await sceneStore.except(new Set(listed.map((s) => s.id)));
  return others
    .filter((s) => !s.createdRemotely)
    .map((s) => ({
      id: s.id,
      name: s.name,
      folderId: s.folderId,
      ownerId: userId,
      updatedAt: new Date(s.updatedAt).toISOString(),
      createdAt: new Date(s.updatedAt).toISOString(),
      localOnly: true,
      role: "owner" as const,
    }));
}

/** What this device last saw, to show while the server is asked. Undefined the first time. */
export async function keptWorkspace(userId: string): Promise<Workspace | undefined> {
  const cached = await kv.get<Workspace>(CACHE_KEY);
  if (!cached) return;
  // Boards that were only here may have been sent or removed since.
  const scenes = cached.scenes.filter((s) => !s.localOnly);
  return { ...cached, scenes: [...scenes, ...(await localOnlyScenes(userId, [...scenes, ...cached.shared]))] };
}

/** Folders and boards for the dashboard. Falls back to the last cached copy when offline. */
export async function loadWorkspace(userId: string): Promise<Workspace> {
  const sb = supabase();
  try {
    const [folders, scenes, members] = await Promise.all([
      sb.from("folders").select("id, name, parent_id").is("deleted_at", null).order("name"),
      sb.from("scenes").select("id, name, folder_id, owner_id, updated_at, created_at").is("deleted_at", null).is("board_id", null),
      sb.from("scene_members").select("scene_id, role").eq("user_id", userId),
    ]);
    const err = folders.error ?? scenes.error ?? members.error;
    if (err) throw err;
    // Pages shared with you on their own (not their whole board) are listed like boards.
    const boardIds = new Set((scenes.data ?? []).map((s) => s.id));
    const loose = (members.data ?? []).map((m) => m.scene_id).filter((id) => !boardIds.has(id));
    if (loose.length) {
      const pages = await sb.from("scenes").select("id, title, owner_id, updated_at, created_at").in("id", loose).is("deleted_at", null);
      if (pages.error) throw pages.error;
      scenes.data!.push(...(pages.data ?? []).map((p) => ({ ...p, name: p.title, folder_id: null })));
    }
    const roles = new Map((members.data ?? []).map((m) => [m.scene_id, m.role]));
    const all = (scenes.data ?? []).map(toScene);
    const ws: Workspace = {
      folders: (folders.data ?? []).map((f) => ({ id: f.id, name: f.name, parentId: f.parent_id })),
      scenes: [
        ...all.filter((s) => s.ownerId === userId).map((s) => ({ ...s, role: "owner" as const })),
        ...(await localOnlyScenes(userId, all)),
      ],
      shared: all.filter((s) => s.ownerId !== userId).map((s) => ({ ...s, role: roles.get(s.id) ?? "viewer" })),
      offline: false,
    };
    // An answer that comes after someone else signed in isn't theirs to keep.
    // A full device must not make it look offline.
    if (localUser() === userId) await kv.set(CACHE_KEY, ws).catch(() => {});
    return ws;
  } catch {
    const kept = (await keptWorkspace(userId)) ?? { folders: [], scenes: await localOnlyScenes(userId, []), shared: [] };
    return { ...kept, offline: true };
  }
}

export async function searchScenes(query: string): Promise<SceneItem[]> {
  const { data, error } = await supabase().rpc("search_scenes", { p_query: query });
  if (error) throw error;
  return (data ?? []).map((r) => toScene(r as SceneRow));
}

function check<T extends { error: unknown }>(res: T): T {
  if (res.error) throw res.error;
  return res;
}

export async function createFolder(name: string, parentId: string | null) {
  check(await supabase().from("folders").insert({ name: name.trim() || "New folder", parent_id: parentId }));
}

export async function renameFolder(id: string, name: string) {
  check(await supabase().from("folders").update({ name: name.trim() || "Untitled folder" }).eq("id", id));
}

export async function moveFolder(id: string, parentId: string | null) {
  check(await supabase().from("folders").update({ parent_id: parentId }).eq("id", id));
}

export async function renameScene(id: string, name: string) {
  const clean = name.trim().slice(0, 200) || "Untitled";
  const local = await sceneStore.load(id);
  if (local) await sceneStore.save({ ...local, name: clean });
  if (local && !local.createdRemotely) return;
  check(await supabase().from("scenes").update({ name: clean }).eq("id", id));
}

export async function moveScenes(ids: string[], folderId: string | null) {
  for (const id of ids) {
    const local = await sceneStore.load(id);
    if (local) await sceneStore.save({ ...local, folderId });
  }
  check(await supabase().from("scenes").update({ folder_id: folderId }).in("id", ids));
}

/** Copies the board, all its pages, their elements and their image files. */
export async function duplicateScene(id: string): Promise<string> {
  const sb = supabase();
  const { data, error } = await sb.rpc("duplicate_scene", { p_scene: id });
  if (error) throw error;
  const result = data as { id: string; pages: Record<string, string> };
  const pairs = [[id, result.id], ...Object.entries(result.pages ?? {})];
  await Promise.all(
    pairs.map(async ([from, to]) => {
      const { data: files } = await sb.storage.from(BUCKET).list(from, { limit: 1000 });
      await Promise.all((files ?? []).map((f) => sb.storage.from(BUCKET).copy(`${from}/${f.name}`, `${to}/${f.name}`)));
    }),
  );
  return result.id;
}

/** A board's own id and the ids of all its pages. */
async function withPages(boardIds: string[]) {
  if (!boardIds.length) return [];
  const { data } = await supabase().from("scenes").select("id").in("board_id", boardIds);
  return [...boardIds, ...(data ?? []).map((p) => p.id)];
}

export async function trashItems(folderIds: string[], sceneIds: string[]) {
  check(await supabase().rpc("trash_items", { p_folders: folderIds, p_scenes: sceneIds }));
}

export async function restoreItems(folderIds: string[], sceneIds: string[]) {
  check(await supabase().rpc("restore_items", { p_folders: folderIds, p_scenes: sceneIds }));
}

export async function loadTrash(): Promise<{ folders: FolderItem[]; scenes: SceneItem[] }> {
  const sb = supabase();
  const [folders, scenes] = await Promise.all([
    sb.from("folders").select("id, name, parent_id, deleted_at").not("deleted_at", "is", null),
    sb.from("scenes").select("id, name, folder_id, owner_id, updated_at, created_at, deleted_at").not("deleted_at", "is", null).is("board_id", null),
  ]);
  check(folders);
  check(scenes);
  const trashedFolders = (folders.data ?? []).map((f) => ({ id: f.id, name: f.name, parentId: f.parent_id, deletedAt: f.deleted_at }));
  const trashedIds = new Set(trashedFolders.map((f) => f.id));
  // Show only top-level trashed items; contents come back with their folder.
  return {
    folders: trashedFolders.filter((f) => !f.parentId || !trashedIds.has(f.parentId) ||
      trashedFolders.find((p) => p.id === f.parentId)?.deletedAt !== f.deletedAt),
    scenes: (scenes.data ?? [])
      .map(toScene)
      .filter((s) => !s.folderId || !trashedIds.has(s.folderId) ||
        trashedFolders.find((p) => p.id === s.folderId)?.deletedAt !== s.deletedAt),
  };
}

async function removeSceneFiles(sceneIds: string[]) {
  const sb = supabase();
  for (const id of sceneIds) {
    const { data } = await sb.storage.from(BUCKET).list(id, { limit: 1000 });
    if (data?.length) await sb.storage.from(BUCKET).remove(data.map((f) => `${id}/${f.name}`));
    await sceneStore.remove(id);
  }
}

/** Permanently delete. Files go first so nothing is left orphaned in storage. */
export async function deleteForever(folderIds: string[], sceneIds: string[]) {
  const sb = supabase();
  const inFolders: string[] = [];
  for (const f of folderIds) {
    const { data: sub } = await sb.rpc("folder_subtree", { p_folder: f });
    const subIds = (sub ?? []) as unknown as string[];
    if (subIds.length) {
      const { data } = await sb.from("scenes").select("id").in("folder_id", subIds);
      inFolders.push(...(data ?? []).map((s) => s.id));
    }
  }
  await removeSceneFiles(await withPages([...sceneIds, ...inFolders]));
  if (sceneIds.length) check(await sb.from("scenes").delete().in("id", sceneIds));
  if (folderIds.length) check(await sb.from("folders").delete().in("id", folderIds));
}
