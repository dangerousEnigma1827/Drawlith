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

const open = new Map<string, Promise<IDBPDatabase<DrawlithDB>>>();

/** Where a page's Home View is kept (see home-view.ts). */
export const homeKey = (sceneId: string) => `home:${sceneId}`;

/** One database per signed-in user so accounts on a shared device never mix. */
let currentUser = "anonymous";

export function setLocalUser(userId: string) {
  currentUser = userId;
}

export const localUser = () => currentUser;

const openUserDb = (userId: string) =>
  openDB<DrawlithDB>(`drawlith:${userId}`, 1, {
    upgrade(db) {
      db.createObjectStore("scenes", { keyPath: "id" });
      db.createObjectStore("files", { keyPath: "fileId" });
      db.createObjectStore("kv");
    },
  });

export function localDb(userId = currentUser) {
  let db = open.get(userId);
  if (!db) {
    db = openUserDb(userId);
    open.set(userId, db);
  }
  return db;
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
  // What the guest saved to use again: styles, palettes, components and templates, with their pictures.
  type Saved = { id: string; pending?: unknown; data?: { files?: string[] } };
  const saved = ((await from.get("kv", "assets")) ?? []) as Saved[];
  if (saved.length) {
    const place = `assets/${userId}`;
    const pictures = await Promise.all([...new Set(saved.flatMap((a) => a.data?.files ?? []))].map(async (id) => (await to.get("files", id)) ?? (await from.get("files", id))));
    const tx = to.transaction(["files", "kv"], "readwrite");
    const theirs = ((await tx.objectStore("kv").get("assets")) ?? []) as Saved[];
    const known = new Set(theirs.map((a) => a.id));
    await Promise.all([
      ...pictures.flatMap((f) => (f ? [tx.objectStore("files").put({ ...f, pendingFor: f.uploadedTo.includes(place) ? f.pendingFor : [...new Set([...f.pendingFor, place])] })] : [])),
      tx.objectStore("kv").put([...theirs, ...saved.filter((a) => !known.has(a.id)).map((a) => ({ ...a, pending: a.id }))], "assets"),
      tx.done,
    ]);
    await from.delete("kv", "assets");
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

/** `userId` for what is open while the account can change under it: it goes on writing to whom it belongs. Otherwise whoever is signed in. */
export const sceneStoreOf = (userId?: string) => ({
  async load(id: string) {
    return (await localDb(userId)).get("scenes", id);
  },
  async save(scene: LocalScene) {
    await (await localDb(userId)).put("scenes", scene);
  },
  async remove(id: string) {
    await (await localDb(userId)).delete("scenes", id);
  },
  /** Every one kept here but those named. A board can be large; the ones already known needn't be read. */
  async except(known: ReadonlySet<string>) {
    const db = await localDb(userId);
    const ids = (await db.getAllKeys("scenes")).filter((id) => !known.has(id));
    return (await Promise.all(ids.map((id) => db.get("scenes", id)))).flatMap((s) => (s ? [s] : []));
  },
});
export const sceneStore = sceneStoreOf();

export const kvOf = (userId?: string) => ({
  async get<T>(key: string) {
    return (await (await localDb(userId)).get("kv", key)) as T | undefined;
  },
  async set(key: string, value: unknown) {
    await (await localDb(userId)).put("kv", value, key);
  },
  /** Changes values from what they are now, in one step: another tab doing the same waits its turn. */
  async edit<T extends unknown[]>(keys: { [I in keyof T]: string }, change: (now: Partial<T>) => T): Promise<T> {
    const tx = (await localDb(userId)).transaction("kv", "readwrite");
    const next = change((await Promise.all(keys.map((k) => tx.store.get(k)))) as Partial<T>);
    await Promise.all([...next.map((v, i) => tx.store.put(v, keys[i])), tx.done]);
    return next;
  },
});
export const kv = kvOf();
