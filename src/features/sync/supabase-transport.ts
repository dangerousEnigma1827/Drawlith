"use client";

import type { PostgrestError } from "@supabase/supabase-js";
import { NO_SESSION, supabase } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";
import { savedSettings } from "./board-settings";
import type { SyncElement } from "./merge";
import { SyncError, type SceneTransport } from "./scene-sync";

export function toSyncError(error: PostgrestError | { message: string; code?: string }): SyncError {
  const code = error.code ?? "";
  if (error.message.includes(NO_SESSION)) {
    // Offline, the sign-in can't be renewed either: the connection is what is missing.
    return new SyncError(error.message, typeof navigator !== "undefined" && navigator.onLine === false ? "network" : "auth");
  }
  // The server found the token expired or invalid.
  if (/^PGRST30[1-3]$/.test(code)) return new SyncError(error.message, "auth");
  if (code === "42501") return new SyncError(error.message, "forbidden");
  if (code === "P0002" || code === "PGRST116") return new SyncError(error.message, "not-found");
  if (code === "54000") return new SyncError(error.message, "limit");
  // supabase-js reports fetch failures with an empty code.
  if (!code || /fetch|network/i.test(error.message)) return new SyncError(error.message, "network");
  return new SyncError(error.message, "other");
}

let renewedAt = 0;

/**
 * What a failed save really means. A refusal alone doesn't prove that access was removed, so the
 * server is asked for this person's role; only an answer without edit rights counts.
 */
export async function explainFailure(error: PostgrestError, sceneId: string, userId: string): Promise<SyncError> {
  const err = toSyncError(error);
  const { auth } = supabase();
  // The server says expired while this device's clock says valid: only a forced renewal helps.
  // At most once a minute: a renewal starts a retry, which must not turn into a loop.
  if (err.kind === "auth" && error.code && Date.now() - renewedAt > 60_000) {
    renewedAt = Date.now();
    await auth.refreshSession();
  }
  if (err.kind !== "forbidden" && err.kind !== "not-found") return err;
  const { data } = await auth.getSession();
  if (data.session?.user.id !== userId) return new SyncError("Signed in as someone else", "auth");
  const { data: role, error: unknown } = await supabase().rpc("scene_role", { p_scene: sceneId });
  if (unknown) {
    const why = toSyncError(unknown);
    return why.kind === "forbidden" ? new SyncError(why.message, "auth") : why;
  }
  return role === "owner" || role === "editor" ? new SyncError(err.message, "other") : err;
}

/** Calls back when a waiting retry should go now: the page is in view again, or the sign-in was renewed. */
export function onRecovery(callback: () => void) {
  const visible = () => {
    if (document.visibilityState === "visible") callback();
  };
  document.addEventListener("visibilitychange", visible);
  const { data } = supabase().auth.onAuthStateChange((event) => {
    if (event === "TOKEN_REFRESHED" || event === "SIGNED_IN") setTimeout(callback);
  });
  return () => {
    document.removeEventListener("visibilitychange", visible);
    data.subscription.unsubscribe();
  };
}

/** The server as `userId` sees it. */
export const supabaseTransport = (userId: string): SceneTransport => ({
  async createScene(scene) {
    // Plain insert: an upsert would also need the SELECT policy, which can't see a row that isn't there yet.
    const { error } = await supabase().from("scenes").insert({ id: scene.id, name: scene.name, folder_id: scene.folderId });
    if (!error || error.code === "23505") return; // 23505: already created (retry)
    // The board isn't there yet, so a refusal can't mean that access to it was removed.
    throw error.code === "42501" ? new SyncError(error.message, "other") : await explainFailure(error, scene.id, userId);
  },

  async push(sceneId, elements, appState) {
    const { data, error } = await supabase().rpc("push_elements", {
      p_scene: sceneId,
      p_elements: elements as unknown as Json,
      p_app_state: (appState ?? undefined) as Json | undefined,
    });
    if (error) throw await explainFailure(error, sceneId, userId);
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
    if (error) throw await explainFailure(error, sceneId, userId);
    const rows = data ?? [];
    return { elements: rows.map((r) => r.data as unknown as SyncElement), seqs: rows.map((r) => Number(r.seq)) };
  },

  async settings(sceneId) {
    const { data, error } = await supabase().from("scenes").select("app_state").eq("id", sceneId).maybeSingle();
    if (error) throw await explainFailure(error, sceneId, userId);
    return data && savedSettings(data.app_state);
  },
});
