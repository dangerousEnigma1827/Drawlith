"use client";

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { LocalScene } from "@/features/sync/scene-sync";

export interface LocalFile {
  fileId: string;
  mimeType: string;
  dataURL: string;
  created: number;
  /** Scene ids whose storage folder already holds this file. */
  uploadedTo: string[];
  /** Scene ids that still need it uploaded. */
  pendingFor: string[];
}

interface DrawlithDB extends DBSchema {
  scenes: { key: string; value: LocalScene };
  files: { key: string; value: LocalFile };
  kv: { key: string; value: unknown };
}

let dbPromise: Promise<IDBPDatabase<DrawlithDB>> | undefined;

/** Where a page's Home View is kept (see home-view.ts). */
export const homeKey = (sceneId: string) => `home:${sceneId}`;

/** One database per signed-in user so accounts on a shared device never mix. */
let currentUser = "anonymous";

export function setLocalUser(userId: string) {
  if (userId === currentUser) return;
  currentUser = userId;
  dbPromise = undefined;
}

const openUserDb = (userId: string) =>
  openDB<DrawlithDB>(`drawlith:${userId}`, 1, {
    upgrade(db) {
      db.createObjectStore("scenes", { keyPath: "id" });
      db.createObjectStore("files", { keyPath: "fileId" });
      db.createObjectStore("kv");
    },
  });

export function localDb() {
  dbPromise ??= openUserDb(currentUser);
  return dbPromise;
}

/**
 * Signing in from a guest session: the boards the guest drew (never on the server) move into the
 * account's local database, with their images and Home Views, and sync from there as the account's own. Nothing
 * crosses the network here; the server still checks ownership when they are pushed.
 * Returns the moved board ids, most recent first.
 */
export async function adoptGuestDrafts(guestId: string, userId: string): Promise<string[]> {
  if (guestId === userId) return [];
  const [from, to] = await Promise.all([openUserDb(guestId), openUserDb(userId)]);
  const drafts = (await from.getAll("scenes")).filter((s) => !s.createdRemotely);
  if (drafts.length) {
    const files = await from.getAll("files");
    const homes = await Promise.all(drafts.map(async (s) => [homeKey(s.id), await from.get("kv", homeKey(s.id))] as const));
    const tx = to.transaction(["scenes", "files", "kv"], "readwrite");
    await Promise.all([...homes.flatMap(([key, home]) => (home ? [tx.objectStore("kv").put(home, key)] : [])), ...drafts.map((s) => tx.objectStore("scenes").put(s)), ...files.map((f) => tx.objectStore("files").put(f)), tx.done]);
    const out = from.transaction("scenes", "readwrite");
    await Promise.all([...drafts.map((s) => out.store.delete(s.id)), out.done]);
  }
  from.close();
  to.close();
  return drafts.sort((a, b) => b.updatedAt - a.updatedAt).map((s) => s.id);
}

/** A guest's boards on this device, most recent first. */
export async function guestDrafts(): Promise<string[]> {
  const all = await (await localDb()).getAll("scenes");
  return all.filter((s) => !s.createdRemotely).sort((a, b) => b.updatedAt - a.updatedAt).map((s) => s.id);
}

export const sceneStore = {
  async load(id: string) {
    return (await localDb()).get("scenes", id);
  },
  async save(scene: LocalScene) {
    await (await localDb()).put("scenes", scene);
  },
  async remove(id: string) {
    await (await localDb()).delete("scenes", id);
  },
  async all() {
    return (await localDb()).getAll("scenes");
  },
};

export const kv = {
  async get<T>(key: string) {
    return (await (await localDb()).get("kv", key)) as T | undefined;
  },
  async set(key: string, value: unknown) {
    await (await localDb()).put("kv", value, key);
  },
};
