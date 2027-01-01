"use client";

import type { LibraryItems } from "@excalidraw/excalidraw/types";
import { kv } from "@/lib/local/db";
import { supabase } from "@/lib/supabase/client";

const KEY = "library";
/** Ids removed here that the server still has. */
const GONE = "library-removed";
/** Ids the server had after the last exchange, so that one missing there was removed on another device. */
const SYNCED = "library-synced";
type Kept = [items: LibraryItems, gone: string[], synced: string[] | null];
const edit = (change: (items: LibraryItems, gone: string[], synced: string[] | null) => Kept) =>
  kv.edit<Kept>([KEY, GONE, SYNCED], ([items, gone, synced]) => change(items ?? [], gone ?? [], synced ?? null));

/** The items the editor was given or last reported: what differs from these was changed here. */
let shown = new Set<string>();

/** This device's items and the server's as one. Nothing removed on either side comes back. */
export function joinLibraries(local: LibraryItems, gone: readonly string[], synced: readonly string[] | null, remote: LibraryItems): LibraryItems {
  const there = new Set(remote.map((i) => i.id));
  // Without a record of what the server had, an item it lacks may be new here: keep it.
  const kept = local.filter((i) => there.has(i.id) || !synced?.includes(i.id));
  const here = new Set(local.map((i) => i.id));
  return [...kept, ...remote.filter((i) => !here.has(i.id) && !gone.includes(i.id))];
}

/** Brings this device and the server together. Throws without a connection: what is pending stays, and goes next time. */
async function exchange() {
  const { data: signedIn } = await supabase().auth.getSession();
  const owner = signedIn.session?.user.id;
  if (!owner) return;
  const table = () => supabase().from("libraries");
  const { data, error } = await table().select("items").maybeSingle();
  if (error) throw error;
  const remote = (data?.items as unknown as LibraryItems | undefined) ?? [];
  const [local, gone, synced] = await edit((...now) => now);
  const next = joinLibraries(local, gone, synced, remote);
  const ids = next.map((i) => i.id);
  if (ids.length !== remote.length || remote.some((i) => !ids.includes(i.id))) {
    const { error: refused } = await table().upsert({ owner_id: owner, items: next as never, updated_at: new Date().toISOString() });
    if (refused) throw refused;
  }
  // From what is stored by now: something may have been added or removed meanwhile.
  await edit((l, g) => [joinLibraries(l, g, synced, remote), g.filter((id) => !gone.includes(id)), ids]);
}

let running: Promise<void> = Promise.resolve();
const sync = () => (running = running.then(exchange, exchange));

const kept = async () => (await kv.get<LibraryItems>(KEY)) ?? [];

/** This device's copy, at once. */
export async function loadLibrary(): Promise<LibraryItems> {
  const items = await kept();
  shown = new Set(items.map((i) => i.id));
  return items;
}

/** Brings it up to date with the server. Resolves to the items when they are others than the editor has. */
export async function refreshLibrary(): Promise<LibraryItems | null> {
  await sync();
  const items = await kept();
  if (items.length === shown.size && items.every((i) => shown.has(i.id))) return null;
  shown = new Set(items.map((i) => i.id));
  return items;
}

let timer: ReturnType<typeof setTimeout> | undefined;

/** Keeps what changed in the editor's items. Starts from what is stored, so two tabs never undo each other. */
export async function saveLibrary(items: LibraryItems) {
  const now = new Set(items.map((i) => i.id));
  const added = items.filter((i) => !shown.has(i.id));
  const removed = [...shown].filter((id) => !now.has(id));
  shown = now;
  if (!added.length && !removed.length) return;
  await edit((l, g, s) => {
    const have = new Set(l.map((i) => i.id));
    return [[...added.filter((i) => !have.has(i.id)), ...l.filter((i) => !removed.includes(i.id))], [...new Set([...g, ...removed])].filter((id) => !added.some((i) => i.id === id)), s];
  });
  clearTimeout(timer);
  timer = setTimeout(() => void sync().catch(() => {}), 1000);
}

// What was changed offline goes as soon as there is a connection.
if (typeof window !== "undefined") window.addEventListener("online", () => void (shown.size && sync().catch(() => {})));
