"use client";

import type { PostgrestError } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";
import type { SyncElement } from "./merge";
import { SyncError, type SceneTransport } from "./scene-sync";

export function toSyncError(error: PostgrestError | { message: string; code?: string }): SyncError {
  const code = error.code ?? "";
  if (code === "42501") return new SyncError(error.message, "forbidden");
  if (code === "P0002" || code === "PGRST116") return new SyncError(error.message, "not-found");
  if (code === "54000") return new SyncError(error.message, "limit");
  // supabase-js reports fetch failures with an empty code.
  if (!code || /fetch|network/i.test(error.message)) return new SyncError(error.message, "network");
  return new SyncError(error.message, "other");
}

export const supabaseTransport: SceneTransport = {
  async createScene(scene) {
    // Plain insert: an upsert would also need the SELECT policy, which can't see a row that isn't there yet.
    const { error } = await supabase().from("scenes").insert({ id: scene.id, name: scene.name, folder_id: scene.folderId });
    if (error && error.code !== "23505") throw toSyncError(error); // 23505: already created (retry)
  },

  async push(sceneId, elements, appState) {
    const { data, error } = await supabase().rpc("push_elements", {
      p_scene: sceneId,
      p_elements: elements as unknown as Json,
      p_app_state: (appState ?? undefined) as Json | undefined,
    });
    if (error) throw toSyncError(error);
    const result = data as { seq: number; rejected: SyncElement[] };
    return { seq: result.seq, rejected: result.rejected ?? [] };
  },

  async pull(sceneId, after, limit) {
    const { data, error } = await supabase().rpc("pull_elements", {
      p_scene: sceneId,
      p_seq: after.seq,
      p_id: after.id,
      p_limit: limit,
    });
    if (error) throw toSyncError(error);
    const rows = data ?? [];
    return { elements: rows.map((r) => r.data as unknown as SyncElement), seqs: rows.map((r) => Number(r.seq)) };
  },
};
