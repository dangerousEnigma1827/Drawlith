"use client";

import type { LibraryItems } from "@excalidraw/excalidraw/types";
import { kv } from "@/lib/local/db";
import { supabase } from "@/lib/supabase/client";

const KEY = "library";

/** Local copy first (offline), refreshed from the server when reachable. */
export async function loadLibrary(): Promise<LibraryItems> {
  const local = (await kv.get<LibraryItems>(KEY)) ?? [];
  try {
    const { data, error } = await supabase().from("libraries").select("items").maybeSingle();
    if (error) return local;
    const remote = (data?.items as unknown as LibraryItems) ?? [];
    // Union of both sides, local order first (items added offline on another device are kept).
    const localIds = new Set(local.map((i) => i.id));
    const merged = [...local, ...remote.filter((i) => !localIds.has(i.id))];
    await kv.set(KEY, merged);
    return merged;
  } catch {
    return local;
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;

export async function saveLibrary(items: LibraryItems) {
  await kv.set(KEY, items);
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const { data } = await supabase().auth.getSession();
    if (!data.session) return;
    await supabase()
      .from("libraries")
      .upsert({ owner_id: data.session.user.id, items: items as never, updated_at: new Date().toISOString() });
  }, 1000);
}
