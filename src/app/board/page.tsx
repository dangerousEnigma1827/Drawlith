"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import type { BoardEditorProps, SceneRole } from "@/features/editor/board-editor";
import { renameScene } from "@/features/scenes/api";
import { kv, sceneStore } from "@/lib/local/db";
import { displayName, isGuest, useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase/client";
import { Splash } from "@/ui/splash";

// Excalidraw touches window at import time, so it is never server-rendered.
const BoardEditor = dynamic(() => import("@/features/editor/board-editor"), {
  ssr: false,
  loading: () => <Splash busy title="Opening board…" />,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Resolved =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "offline-unknown" }
  | { kind: "ready"; props: Omit<BoardEditorProps, "me"> };

type CachedMeta = { role: SceneRole; name: string; folderId: string | null; appState: Record<string, unknown> };

async function resolve(sceneId: string, wantsNew: boolean, folderParam: string | null): Promise<Resolved> {
  const local = await sceneStore.load(sceneId);
  if (local && !local.createdRemotely) {
    return { kind: "ready", props: { sceneId, role: "owner", isNew: true, initialName: local.name, folderId: local.folderId } };
  }
  try {
    const sb = supabase();
    const [{ data: role, error: roleErr }, { data: row }] = await Promise.all([
      sb.rpc("scene_role", { p_scene: sceneId }),
      sb.from("scenes").select("name, folder_id, app_state").eq("id", sceneId).maybeSingle(),
    ]);
    if (roleErr) throw roleErr;
    if (!role || !row) {
      if (wantsNew) {
        return { kind: "ready", props: { sceneId, role: "owner", isNew: true, initialName: "Untitled", folderId: folderParam } };
      }
      return { kind: "missing" };
    }
    const meta: CachedMeta = {
      role: role as SceneRole,
      name: row.name,
      folderId: row.folder_id,
      appState: (row.app_state ?? {}) as Record<string, unknown>,
    };
    await kv.set(`meta:${sceneId}`, meta);
    return {
      kind: "ready",
      props: { sceneId, role: meta.role, isNew: false, initialName: meta.name, folderId: meta.folderId, remoteAppState: meta.appState },
    };
  } catch {
    // Offline: trust what this device knew last time.
    const meta = await kv.get<CachedMeta>(`meta:${sceneId}`);
    if (meta) {
      return {
        kind: "ready",
        props: { sceneId, role: meta.role, isNew: false, initialName: meta.name, folderId: meta.folderId, remoteAppState: meta.appState },
      };
    }
    if (wantsNew) {
      return { kind: "ready", props: { sceneId, role: "owner", isNew: true, initialName: "Untitled", folderId: folderParam } };
    }
    return { kind: "offline-unknown" };
  }
}

/**
 * Keyed by board: with cacheComponents, Next keeps a visited route mounted (hidden) and reuses it,
 * so without the key a second board would inherit the first board's state.
 */
function BoardRoute() {
  const params = useSearchParams();
  const sceneId = params.get("id") ?? "";
  return <Board key={sceneId} sceneId={sceneId} params={params} />;
}

function Board({ sceneId, params }: { sceneId: string; params: URLSearchParams }) {
  const router = useRouter();
  const session = useSession();
  // Captured once per board: the URL loses "new=1" after the board opens.
  const [wantsNew] = useState(() => params.get("new") === "1");
  const [folderParam] = useState(() => params.get("folder"));
  const [state, setState] = useState<Resolved>({ kind: "loading" });

  useEffect(() => {
    if (session.status === "signed-out") router.replace(`/login`);
  }, [session.status, router]);

  useEffect(() => {
    if (session.status !== "signed-in" || !UUID.test(sceneId)) return;
    let cancelled = false;
    void resolve(sceneId, wantsNew && !isGuest(session.session), folderParam).then((r) => !cancelled && setState(r));
    return () => {
      cancelled = true;
    };
  }, [session, sceneId, wantsNew, folderParam]);

  useEffect(() => {
    // Drop "new=1" once the board exists, so a reload doesn't depend on it.
    if (state.kind === "ready" && wantsNew) history.replaceState(null, "", `/board?id=${sceneId}`);
  }, [state.kind, wantsNew, sceneId]);

  if (!UUID.test(sceneId)) return <Splash title="This board link is incomplete" action={{ href: "/", label: "Go to your boards" }} />;
  if (session.status !== "signed-in" || state.kind === "loading") return <Splash busy title="Opening board…" />;
  if (state.kind === "missing") {
    return (
      <Splash title="This board isn't available" action={isGuest(session.session) ? undefined : { href: "/", label: "Go to your boards" }}>
        It may have been deleted or moved to the trash, or your access was removed.
      </Splash>
    );
  }
  if (state.kind === "offline-unknown") {
    return (
      <Splash title="You're offline" action={{ href: "/", label: "Go to your boards" }}>
        This board hasn't been opened on this device yet, so it isn't available offline.
      </Splash>
    );
  }
  const guest = isGuest(session.session);
  const name = guest ? (localStorage.getItem("drawlith:guest-name") ?? "Guest") : displayName(session.session);
  return (
    <BoardEditor
      key={sceneId}
      {...state.props}
      me={{ userId: session.session.user.id, name, isGuest: guest }}
      onRename={(next) => void renameScene(sceneId, next).catch(() => {})}
    />
  );
}

export default function BoardPage() {
  return (
    <Suspense fallback={<Splash busy title="Opening board…" />}>
      <BoardRoute />
    </Suspense>
  );
}
