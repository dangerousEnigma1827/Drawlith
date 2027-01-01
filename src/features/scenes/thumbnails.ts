"use client";

import { kv, localUser } from "@/lib/local/db";
import { supabase } from "@/lib/supabase/client";
import type { SceneItem } from "./api";

/** Where a board's previews can be loaded from: one for each theme, if it was made. */
export type Thumb = {
  light?: string;
  dark?: string;
  /** When these addresses were given, and the board's last change by then. */
  at: number;
  of: string;
};
export type Thumbs = Record<string, Thumb>;

const KEY = "thumbnails";
const TRIED = "thumbnails-tried";
const LIFE_S = 3600;
const MINUTE = 60_000;

/**
 * Whether an address can be used again, which also lets the browser use the picture it has. The preview of
 * a change follows a little later, so one asked for right after a change may be of the board before it.
 */
export function isFresh(t: Thumb | undefined, updatedAt: string, now: number) {
  return !!t && now - t.at < (LIFE_S - 600) * 1000 && t.of === updatedAt && t.at - Date.parse(updatedAt) > MINUTE;
}

/** The addresses this device was last given that still work. */
export async function keptThumbs(): Promise<Thumbs> {
  const now = Date.now();
  const kept = (await kv.get<Thumbs>(KEY)) ?? {};
  return Object.fromEntries(Object.entries(kept).filter(([, t]) => now - t.at < (LIFE_S - 60) * 1000));
}

/** A new preview was stored: the picture at the address given before is out of date. */
export const forgetThumb = (sceneId: string) =>
  kv.edit<[Thumbs]>([KEY], ([now]) => {
    const next = { ...now };
    delete next[sceneId];
    return [next];
  });

/** Previews of these boards. Asks only for those `known` has no good address for, all at once. */
export async function loadThumbs(scenes: readonly SceneItem[], known: Thumbs): Promise<Thumbs> {
  const user = localUser();
  const now = Date.now();
  const out: Thumbs = {};
  const ask: SceneItem[] = [];
  for (const s of scenes) {
    if (s.localOnly) continue;
    if (isFresh(known[s.id], s.updatedAt, now)) out[s.id] = known[s.id];
    else ask.push(s);
  }
  if (!ask.length) return out;
  const { data, error } = await supabase()
    .storage.from("scenes")
    .createSignedUrls(
      ask.flatMap((s) => [`${s.id}/thumbnail.webp`, `${s.id}/thumbnail-dark.webp`]),
      LIFE_S,
    );
  // Keep what there is; the next refresh asks again.
  if (error || !data) return { ...known, ...out };
  for (const s of ask) out[s.id] = { at: now, of: s.updatedAt };
  for (const { signedUrl, path } of data) {
    if (!signedUrl || !path) continue;
    const [id, file] = path.split("/");
    if (out[id]) out[id][file === "thumbnail-dark.webp" ? "dark" : "light"] = signedUrl;
  }
  if (localUser() === user) await kv.set(KEY, out).catch(() => {});
  return out;
}

/** Boards whose preview is only for the light theme, and that you may give another. */
export const lacksDark = (s: SceneItem, t: Thumb | undefined) => !!t?.light && !t.dark && !s.localOnly && s.role !== "viewer" && !!s.role;

export const idle = () => new Promise<void>((done) => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => done(), { timeout: 5000 }) : setTimeout(done, 500)));

/**
 * Makes the missing dark previews of these boards, one at a time while the page is idle. Each is tried once
 * for each state of the board: what can't be made now is made when the board is opened.
 */
export async function fillDarkThumbs(scenes: readonly SceneItem[], userId: string, stopped: () => boolean) {
  const over = () => stopped() || localUser() !== userId || navigator.onLine === false;
  for (const s of scenes) {
    await idle();
    if (over()) return;
    const tried = (await kv.get<Record<string, string>>(TRIED)) ?? {};
    if (tried[s.id] === s.updatedAt) continue;
    // The editor's module sets up how the board is drawn (typefaces, effects).
    await import("@/features/editor/board-editor");
    const { addDarkThumbnail } = await import("@/features/editor/thumbnail");
    if (over()) return;
    await kv.set(TRIED, { ...tried, [s.id]: s.updatedAt });
    await addDarkThumbnail(s.id, userId).catch(() => {});
  }
}
