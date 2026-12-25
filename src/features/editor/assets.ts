"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";
import { useMemo, useSyncExternalStore } from "react";
import { SceneFiles } from "@/features/sync/files";
import { kv } from "@/lib/local/db";
import { supabase } from "@/lib/supabase/client";
import { offerUndo } from "./chrome/undo-notice";

/**
 * What you keep to use again on any board. It is on this device first, so it works offline and for
 * guests; with an account it is also on the server, which decides once a change of yours has reached it.
 */
export interface Drawn {
  elements: ExcalidrawElement[];
  /** Ids of the pictures in it. */
  files: string[];
  /** Goes up each time a component is changed. */
  v: number;
}
export type Kinds = { component: Drawn; template: Drawn; style: unknown; palette: unknown };
export type Kind = keyof Kinds;
export type Asset<K extends Kind = Kind> = { id: string; kind: K; name: string; data: Kinds[K]; /** Not on the server yet. */ pending?: boolean };

const LIST = "assets";
const GONE = "assets-removed";
let list: readonly Asset[] = [];
let gone: string[] = [];
let ready: Promise<void> | null = null;
/** The account they belong to; null for a guest. */
let owner: string | null = null;
let files = new SceneFiles("assets/guest", false);
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

async function keep(next: readonly Asset[]) {
  list = next;
  listeners.forEach((l) => l());
  await Promise.all([kv.set(LIST, list), kv.set(GONE, gone)]);
}

/** Reads what this person has: this device's copy at once, then the server's. */
export function openAssets(user: { userId: string; isGuest: boolean }) {
  const account = user.isGuest ? null : user.userId;
  if (ready && account === owner) return ready;
  owner = account;
  files = new SceneFiles(`assets/${account ?? "guest"}`, !!account);
  ready = (async () => {
    gone = (await kv.get<string[]>(GONE)) ?? [];
    await keep([...((await kv.get<Asset[]>(LIST)) ?? []), ...oldStyles()]);
    void sync();
  })();
  return ready;
}

/** Styles saved before they moved here from this browser's own storage. */
function oldStyles(): Asset[] {
  try {
    const raw = JSON.parse(localStorage.getItem("drawlith:styles") ?? "[]") as { id: string; name: string; look: unknown }[];
    localStorage.removeItem("drawlith:styles");
    return raw.filter((s) => s?.look && s.name).map((s) => ({ id: crypto.randomUUID(), kind: "style", name: String(s.name).slice(0, 120), data: s.look, pending: true }));
  } catch {
    return [];
  }
}

/** The server has no room for the rest: it stays on this device. */
let full = false;
export const useLibraryFull = () => useSyncExternalStore(subscribe, () => full, () => false);

let running: Promise<void> | null = null;
let again = false;
function sync(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = exchange()
    .catch(() => {}) // Offline: what is pending goes next time.
    .finally(() => {
      running = null;
      if (again) {
        again = false;
        void sync();
      }
    });
  return running;
}

async function exchange() {
  if (!owner) return;
  const me = owner;
  const table = () => supabase().from("assets");
  if (gone.length) {
    const ids = gone;
    const { error } = await table().delete().in("id", ids);
    if (error) throw error;
    gone = gone.filter((id) => !ids.includes(id));
  }
  await files.upload();
  full = false;
  for (const a of list.filter((x) => x.pending)) {
    const { error } = await table().upsert({ id: a.id, kind: a.kind, name: a.name, data: a.data as never });
    if (error?.message.includes("library_full")) {
      full = true;
      continue;
    }
    if (error) throw error;
    // Changed again meanwhile: that change still has to go.
    if (me === owner) await keep(list.map((x) => (x === a ? { ...a, pending: undefined } : x)));
  }
  const { data, error } = await table().select("id, kind, name, data").order("created_at");
  if (error || me !== owner) return;
  const mine = new Map(list.filter((a) => a.pending).map((a) => [a.id, a]));
  const theirs = (data as unknown as Asset[]).filter((a) => !gone.includes(a.id));
  const known = new Set(theirs.map((a) => a.id));
  await keep([...theirs.map((a) => mine.get(a.id) ?? a), ...[...mine.values()].filter((a) => !known.has(a.id))]);
}

export async function putAsset<K extends Kind>(asset: Omit<Asset<K>, "id"> & { id?: string }, pictures?: BinaryFiles) {
  await ready;
  const made = { ...asset, name: asset.name.trim().slice(0, 120) || "Untitled", id: asset.id ?? crypto.randomUUID(), pending: true } as Asset<K>;
  if (pictures) await files.remember(pictures);
  gone = gone.filter((id) => id !== made.id);
  await keep(list.some((a) => a.id === made.id) ? list.map((a) => (a.id === made.id ? (made as Asset) : a)) : [...list, made as Asset]);
  void sync();
  return made;
}

export async function removeAsset(id: string) {
  await ready;
  const was = assetById(id);
  if (!was) return;
  if (owner) gone = [...gone, id];
  await keep(list.filter((a) => a.id !== id));
  void sync();
  offerUndo(`Removed “${was.name}”`, () => void putAsset(was));
}

/** The pictures of a component or template, for the board it goes on. */
export const assetFiles = (a: { data: Drawn }) => (a.data.files.length ? files.load(a.data.files) : Promise.resolve([]));

export const assetsOf = <K extends Kind>(kind: K) => list.filter((a) => a.kind === kind) as Asset<K>[];
export const assetById = (id: string) => list.find((a) => a.id === id);

const NONE: readonly Asset[] = [];
export function useAssets<K extends Kind>(kind: K): Asset<K>[] {
  const all = useSyncExternalStore(subscribe, () => list, () => NONE);
  return useMemo(() => all.filter((a) => a.kind === kind) as Asset<K>[], [all, kind]);
}
