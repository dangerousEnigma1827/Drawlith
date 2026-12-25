"use client";

import { homeKey, kv } from "@/lib/local/db";
import { supabase } from "@/lib/supabase/client";
import type { CanvasView } from "./start-view";

/**
 * The view you chose for a canvas page to open at. It is yours alone, like a bookmark: others on the
 * board keep theirs, and a viewer can have one. On this device first, so it works offline and for
 * guests; with an account it is also on the server, for your other devices.
 */
type Kept = { /** Null once it was reset. */ view: CanvasView | null; /** Not on the server yet. */ pending?: boolean };

/** What the server has: null for no Home, undefined when it can't be asked. */
export async function fetchHome(sceneId: string): Promise<CanvasView | null | undefined> {
  const { data, error } = await supabase().from("home_views").select("scroll_x, scroll_y, zoom").eq("scene_id", sceneId).maybeSingle();
  if (error) return undefined;
  return data && { scrollX: data.scroll_x, scrollY: data.scroll_y, zoom: data.zoom };
}

/** The Home to open at. The server decides, except over a change made here that it doesn't have yet. */
export async function openHome(sceneId: string, remote: CanvasView | null | undefined): Promise<CanvasView | null> {
  const kept = await kv.get<Kept>(homeKey(sceneId));
  if (kept?.pending || remote === undefined) return kept?.view ?? null;
  // A full device must not keep the board from opening.
  await kv.set(homeKey(sceneId), { view: remote } satisfies Kept).catch(() => {});
  return remote;
}

/** Sets the Home, or with null, goes back to having none. */
export const keepHome = (sceneId: string, view: CanvasView | null) =>
  kv.set(homeKey(sceneId), { view: view && { scrollX: view.scrollX, scrollY: view.scrollY, zoom: view.zoom }, pending: true } satisfies Kept);

/** Sends a change the server doesn't have yet; one that can't go now stays pending for the next time. */
export async function pushHome(sceneId: string) {
  const kept = await kv.get<Kept>(homeKey(sceneId));
  if (!kept?.pending) return;
  const { view } = kept;
  const table = supabase().from("home_views");
  const { error } = view
    ? await table.upsert({ scene_id: sceneId, scroll_x: view.scrollX, scroll_y: view.scrollY, zoom: view.zoom })
    : await table.delete().eq("scene_id", sceneId);
  if (error) return;
  // Changed again meanwhile: that change still has to go.
  const now = await kv.get<Kept>(homeKey(sceneId));
  if (JSON.stringify(now) === JSON.stringify(kept)) await kv.set(homeKey(sceneId), { view } satisfies Kept);
}
