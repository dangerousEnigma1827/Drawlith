"use client";

import { homeKey, kv } from "@/lib/local/db";
import { supabase } from "@/lib/supabase/client";
import type { CanvasView } from "./start-view";

/**
 * The view you chose for a canvas page to open at. It is yours alone, like a bookmark: others on the
 * board keep theirs, and a viewer can have one. On this device first, so it works offline and for
 * guests; with an account it is also on the server, for your other devices.
 */
type Kept = CanvasView & { /** Not on the server yet. */ pending?: boolean };

/** What the server has: null for no Home, undefined when it can't be asked. */
export async function fetchHome(sceneId: string): Promise<CanvasView | null | undefined> {
  const { data, error } = await supabase().from("home_views").select("scroll_x, scroll_y, zoom").eq("scene_id", sceneId).maybeSingle();
  if (error) return undefined;
  return data && { scrollX: data.scroll_x, scrollY: data.scroll_y, zoom: data.zoom };
}

/** The Home to open at. The server decides, except over one set here that it doesn't have yet. */
export async function openHome(sceneId: string, remote: CanvasView | null | undefined): Promise<CanvasView | null> {
  const kept = await kv.get<Kept | null>(homeKey(sceneId));
  if (kept?.pending || remote === undefined) return kept ?? null;
  // A full device must not keep the board from opening.
  await kv.set(homeKey(sceneId), remote).catch(() => {});
  return remote;
}

export const keepHome = (sceneId: string, { scrollX, scrollY, zoom }: CanvasView) =>
  kv.set(homeKey(sceneId), { scrollX, scrollY, zoom, pending: true } satisfies Kept);

/** Sends a Home that isn't on the server yet; one that can't go now stays pending for the next time. */
export async function pushHome(sceneId: string) {
  const kept = await kv.get<Kept | null>(homeKey(sceneId));
  if (!kept?.pending) return;
  const { scrollX, scrollY, zoom } = kept;
  const { error } = await supabase().from("home_views").upsert({ scene_id: sceneId, scroll_x: scrollX, scroll_y: scrollY, zoom });
  if (error) return;
  // Set again meanwhile: that one still has to go.
  const now = await kv.get<Kept | null>(homeKey(sceneId));
  if (now?.scrollX === scrollX && now.scrollY === scrollY && now.zoom === zoom) await kv.set(homeKey(sceneId), { scrollX, scrollY, zoom });
}
