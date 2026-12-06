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

/** One database per signed-in user so accounts on a shared device never mix. */
let currentUser = "anonymous";

export function setLocalUser(userId: string) {
  if (userId === currentUser) return;
  currentUser = userId;
  dbPromise = undefined;
}

export function localDb() {
  dbPromise ??= openDB<DrawlithDB>(`drawlith:${currentUser}`, 1, {
    upgrade(db) {
      db.createObjectStore("scenes", { keyPath: "id" });
      db.createObjectStore("files", { keyPath: "fileId" });
      db.createObjectStore("kv");
    },
  });
  return dbPromise;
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
