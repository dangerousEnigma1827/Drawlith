"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import type { BinaryFileData } from "@excalidraw/excalidraw/types";
import { SceneFiles } from "@/features/sync/files";
import { byIndex, wins, type SyncElement } from "@/features/sync/merge";
import { sceneStore } from "@/lib/local/db";
import { isHiddenLayer } from "@/features/editor/hidden";
import { supabase } from "@/lib/supabase/client";

export type DrawingData = {
  elements: SyncElement[];
  appState: Record<string, unknown>;
  files: BinaryFileData[];
  title: string;
  /** The document this drawing belongs to; null for a canvas page of the board. */
  embeddedIn: string | null;
};
export type DrawingState = { kind: "loading" } | { kind: "denied" } | { kind: "offline" } | ({ kind: "ready" } & DrawingData);

/** A canvas page's current drawing: from the server, or this device's copy when offline. */
export async function loadDrawing(pageId: string): Promise<DrawingState> {
  const sb = supabase();
  try {
    const { data: row, error } = await sb.from("scenes").select("title, app_state, embedded_in").eq("id", pageId).maybeSingle();
    if (error) throw error;
    if (!row) return { kind: "denied" };
    const elements: SyncElement[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error: e } = await sb
        .from("scene_elements")
        .select("data")
        .eq("scene_id", pageId)
        .eq("is_deleted", false)
        .order("element_id")
        .range(from, from + 999);
      if (e) throw e;
      elements.push(...data.map((r) => r.data as unknown as SyncElement));
      if (data.length < 1000) break;
    }
    return { kind: "ready", ...(await withFiles(pageId, elements)), appState: (row.app_state ?? {}) as Record<string, unknown>, title: row.title, embeddedIn: row.embedded_in };
  } catch {
    const local = await sceneStore.load(pageId);
    if (!local) return { kind: "offline" };
    return { kind: "ready", ...(await withFiles(pageId, local.elements)), appState: local.appState, title: local.name, embeddedIn: null };
  }
}

/** The frames of a canvas, in reading order, as they can be shown in a document. */
export async function framesOf(pageId: string): Promise<{ id: string; name: string }[]> {
  const { data, error } = await supabase().from("scene_elements").select("data").eq("scene_id", pageId).eq("is_deleted", false).in("data->>type", ["frame", "magicframe"]);
  if (error) throw error;
  const frames = data.map((r) => r.data as unknown as SyncElement).filter(isShown) as (SyncElement & { x: number; y: number; name?: string | null })[];
  return frames.sort((a, b) => a.y - b.y || a.x - b.x).map((f, i) => ({ id: f.id, name: f.name || `Frame ${i + 1}` }));
}

const isShown = (e: SyncElement) => !e.isDeleted && !isHiddenLayer(e);

async function withFiles(pageId: string, elements: SyncElement[]) {
  const ids = elements.flatMap((e) => (e.type === "image" && typeof e.fileId === "string" ? [e.fileId] : []));
  const files = ids.length ? await new SceneFiles(pageId, false).load(ids).catch(() => []) : [];
  return { elements: elements.filter(isShown).sort(byIndex), files };
}

/** Merge live deltas from the canvas into a drawing (same rule as everywhere: higher version wins). */
export function mergeDelta(current: SyncElement[], delta: SyncElement[]) {
  const byId = new Map(current.map((e) => [e.id, e]));
  for (const e of delta) if (wins(e, byId.get(e.id))) byId.set(e.id, e);
  return [...byId.values()].filter(isShown).sort(byIndex);
}

// ---------------------------------------------------------------------------
// Live: one subscription per canvas page however many blocks show it.

type Listener = (delta: SyncElement[] | null) => void;
const listeners = new Map<string, Set<Listener>>();
const channels = new Map<string, RealtimeChannel>();
// realtime-js shares one channel object per topic, so while the full canvas editor has a page's
// channel open, these watchers step aside (and reload when it closes).
let suspended = false;

function connect(pageId: string) {
  const sb = supabase();
  const channel = sb.channel(`scene-edit:${pageId}`, { config: { private: true, broadcast: { self: false } } });
  channel
    .on("broadcast", { event: "elements" }, ({ payload }) => {
      const els = (payload as { elements?: SyncElement[] }).elements;
      if (Array.isArray(els)) listeners.get(pageId)?.forEach((l) => l(els));
    })
    .on("broadcast", { event: "pull" }, () => listeners.get(pageId)?.forEach((l) => l(null)));
  void sb.realtime.setAuth().then(() => channel.subscribe());
  channels.set(pageId, channel);
}

function disconnect(pageId: string) {
  const channel = channels.get(pageId);
  channels.delete(pageId);
  if (channel) void supabase().removeChannel(channel);
}

/** Calls back with element deltas as people draw, or null when it should reload. */
export function watchDrawing(pageId: string, listener: Listener) {
  const set = listeners.get(pageId) ?? new Set();
  listeners.set(pageId, set);
  set.add(listener);
  if (!suspended && !channels.has(pageId)) connect(pageId);
  return () => {
    set.delete(listener);
    if (!set.size) {
      listeners.delete(pageId);
      disconnect(pageId);
    }
  };
}

export function suspendWatchers() {
  suspended = true;
  for (const id of [...channels.keys()]) disconnect(id);
}

export async function resumeWatchers() {
  // The editor's channels close asynchronously; reconnecting before they're gone would reuse them.
  for (let i = 0; i < 40 && supabase().getChannels().some((c) => [...listeners.keys()].some((id) => c.topic === `realtime:scene-edit:${id}`)); i++) {
    await new Promise((r) => setTimeout(r, 50));
  }
  suspended = false;
  for (const [id, set] of listeners) {
    if (!channels.has(id)) connect(id);
    set.forEach((l) => l(null));
  }
}
