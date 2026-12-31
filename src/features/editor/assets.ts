"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";
import { useMemo, useSyncExternalStore } from "react";
import { SceneFiles } from "@/features/sync/files";
import { kv, localUser } from "@/lib/local/db";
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
type Kind = keyof Kinds;
export type Asset<K extends Kind = Kind> = { id: string; kind: K; name: string; data: Kinds[K]; /** Not on the server yet: names the change, so a later one isn't taken for it. */ pending?: string | true; /** The server's time of its last change. */ at?: string };

const LIST = "assets";
const GONE = "assets-removed";
let list: readonly Asset[] = [];
let gone: string[] = [];
let ready: Promise<void> | null = null;
/** Whose they are, and the account that is; null for a guest. */
let who: string | null = null;
let owner: string | null = null;
let files = new SceneFiles("assets/guest", false);
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  refresh();
  return () => void listeners.delete(l);
};

function show(next: readonly Asset[], removed: string[]) {
  list = next;
  gone = removed;
  listeners.forEach((l) => l());
}
/** Other tabs of this browser show the same things. */
const tabs = typeof window !== "undefined" && "BroadcastChannel" in window ? new BroadcastChannel("drawlith:assets") : null;
tabs?.addEventListener("message", (e) => void (e.data === who && read()));
async function read() {
  const me = who;
  const [l, g] = await Promise.all([kv.get<Asset[]>(LIST), kv.get<string[]>(GONE)]);
  if (me === who) show(l ?? [], g ?? []);
}
/** Every change starts from what is stored, not from what this tab last saw, so two tabs never undo each other. */
async function change(edit: (list: Asset[], gone: string[]) => [Asset[], string[]]) {
  const me = who;
  if (localUser() !== me) return;
  const next = await kv.edit<[Asset[], string[]]>([LIST, GONE], ([l, g]) => edit(l ?? [], g ?? []));
  if (me !== who) return;
  show(...next);
  tabs?.postMessage(me);
}

/** Reads what this person has: this device's copy at once, then the server's. */
export function openAssets(user: { userId: string; isGuest: boolean }) {
  if (ready && user.userId === who) return ready;
  const account = user.isGuest ? null : user.userId;
  who = user.userId;
  owner = account;
  show([], []);
  files = new SceneFiles(`assets/${account ?? "guest"}`, !!account);
  ready = (async () => {
    const old = oldStyles();
    await (old.length ? change((l, g) => [[...l, ...old], g]) : read());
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
/** What it had no room for: not sent again until something is removed. */
const refused = new Set<Asset["pending"]>();
export const useLibraryFull = () => useSyncExternalStore(subscribe, () => full, () => false);

let last = 0;
let running: Promise<void> | null = null;
let again = false;
function sync(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  last = Date.now();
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

/** Brings in what another device saved, unless that was just done. */
const refresh = (age = 10_000) => void (ready && owner && Date.now() - last > age && document.visibilityState === "visible" && navigator.onLine && sync());
if (typeof window !== "undefined") {
  // What was saved offline goes as soon as there is a connection.
  window.addEventListener("online", () => void (ready && sync()));
  window.addEventListener("focus", () => refresh());
  document.addEventListener("visibilitychange", () => refresh());
  // While they are on the screen, with nothing else to say that they changed.
  setInterval(() => listeners.size && refresh(25_000), 30_000);
}

async function exchange() {
  if (!owner) return;
  const me = who;
  const table = () => supabase().from("assets");
  if (gone.length) {
    const ids = gone;
    const { error } = await table().delete().in("id", ids);
    if (error) throw error;
    refused.clear();
    await change((l, g) => [l, g.filter((id) => !ids.includes(id))]);
  }
  await files.upload();
  for (const a of list.filter((x) => x.pending && !refused.has(x.pending))) {
    const { data, error } = await table().upsert({ id: a.id, kind: a.kind, name: a.name, data: a.data as never }).select("updated_at").single();
    if (error?.message.includes("library_full")) {
      refused.add(a.pending);
      continue;
    }
    if (error) throw error;
    // Changed again meanwhile: that change still has to go.
    await change((l, g) => [l.map((x) => (x.id === a.id && x.pending === a.pending ? { ...x, pending: undefined, at: data.updated_at } : x)), g]);
  }
  if (full !== list.some((a) => refused.has(a.pending))) {
    full = !full;
    listeners.forEach((l) => l());
  }
  // First only what there is and since when; then what is new here. Asking often costs little.
  const { data: index, error } = await table().select("id, updated_at").order("created_at");
  if (error) throw error;
  const have = new Map(list.map((a) => [a.id, a]));
  const missing = index.filter(({ id, updated_at }) => !have.get(id)?.pending && have.get(id)?.at !== updated_at && !gone.includes(id)).map((r) => r.id);
  const got = new Map<string, Asset>();
  for (let i = 0; i < missing.length; i += 50) {
    const { data, error } = await table().select("id, kind, name, data, updated_at").in("id", missing.slice(i, i + 50));
    if (error) throw error;
    for (const { updated_at, ...a } of data) got.set(a.id, { ...a, at: updated_at } as unknown as Asset);
  }
  const there = new Set(index.map((r) => r.id));
  if (me !== who || (!got.size && list.every((a) => a.pending || there.has(a.id)))) return;
  await change((l, g) => {
    const mine = new Map(l.map((a) => [a.id, a]));
    const theirs = index.filter((r) => !g.includes(r.id)).flatMap(({ id }) => (mine.get(id)?.pending ? mine.get(id) : (got.get(id) ?? mine.get(id))) ?? []);
    return [[...theirs, ...l.filter((a) => a.pending && !there.has(a.id))], g];
  });
}

export async function putAsset<K extends Kind>(asset: Omit<Asset<K>, "id"> & { id?: string }, pictures?: BinaryFiles) {
  await ready;
  const made = { ...asset, name: asset.name.trim().slice(0, 120) || "Untitled", id: asset.id ?? crypto.randomUUID(), pending: crypto.randomUUID() } as Asset<K>;
  if (pictures) await files.remember(pictures);
  await change((l, g) => [l.some((a) => a.id === made.id) ? l.map((a) => (a.id === made.id ? (made as Asset) : a)) : [...l, made as Asset], g.filter((id) => id !== made.id)]);
  void sync();
  return made;
}

export async function renameAsset(id: string, name: string) {
  const was = assetById(id);
  if (was) await putAsset({ ...was, name });
}

export async function removeAsset(id: string) {
  await ready;
  const was = assetById(id);
  if (!was) return;
  await change((l, g) => [l.filter((a) => a.id !== id), owner ? [...new Set([...g, id])] : g]);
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
