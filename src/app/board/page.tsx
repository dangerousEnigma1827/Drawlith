"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import type { BoardEditorProps, SceneRole } from "@/features/editor/board-editor";
import { fetchHome } from "@/features/editor/home-view";
import { BOARD_POSITION, loadPages, type BoardPages } from "@/features/pages/api";
import { PagesProvider } from "@/features/pages/pages-context";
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

const DocEditor = dynamic(() => import("@/features/docs/doc-editor"), {
  ssr: false,
  loading: () => <div aria-busy="true" className="fixed inset-0 bg-table" />,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PageProps = Omit<BoardEditorProps, "me" | "boardId">;
type Resolved =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "offline-unknown" }
  | { kind: "ready"; props: PageProps; doc?: boolean };

type CachedMeta = { role: SceneRole; name: string; folderId: string | null; appState: Record<string, unknown>; doc?: boolean };

/** A board that exists only as itself: one canvas page. */
const single = (boardId: string, name: string, folderId: string | null): BoardPages => ({
  boardId,
  board: { name, folderId },
  pages: [
    { id: boardId, boardId, kind: "canvas", title: "Canvas", parentId: null, position: BOARD_POSITION, deletedAt: null, embeddedIn: null, updatedAt: new Date().toISOString() },
  ],
});

/** Which board a link points at, and its pages. The link may name the board or one of its pages. */
async function resolveBoard(id: string, wantsNew: boolean, folderParam: string | null) {
  const local = await sceneStore.load(id);
  if (local && !local.createdRemotely) return { pages: single(id, local.name, local.folderId), pageId: id };
  try {
    const { data: row, error } = await supabase().from("scenes").select("id, board_id").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!row) return wantsNew ? { pages: single(id, "Untitled", folderParam), pageId: id } : null;
    const boardId = row.board_id ?? row.id;
    return { pages: await loadPages(boardId), pageId: row.board_id ? row.id : null, boardRole: await role(boardId) };
  } catch {
    // Offline: what this device knew last time.
    const cached = await kv.get<BoardPages>(`pages:${id}`);
    if (cached) return { pages: cached, pageId: null };
    const meta = await kv.get<CachedMeta>(`meta:${id}`);
    if (meta) return { pages: single(id, meta.name, meta.folderId), pageId: id };
    if (wantsNew) return { pages: single(id, "Untitled", folderParam), pageId: id };
    return "offline" as const;
  }
}

async function role(sceneId: string) {
  const { data } = await supabase().rpc("scene_role", { p_scene: sceneId });
  return (data ?? null) as SceneRole | null;
}

async function resolvePage(sceneId: string, wantsNew: boolean, folderParam: string | null): Promise<Resolved> {
  const local = await sceneStore.load(sceneId);
  if (local && !local.createdRemotely) {
    return { kind: "ready", props: { sceneId, role: "owner", isNew: true, initialName: local.name, folderId: local.folderId } };
  }
  try {
    const sb = supabase();
    const [{ data: r, error: roleErr }, { data: row, error: rowErr }, remoteHome] = await Promise.all([
      sb.rpc("scene_role", { p_scene: sceneId }),
      sb.from("scenes").select("name, folder_id, app_state, kind").eq("id", sceneId).maybeSingle(),
      fetchHome(sceneId),
    ]);
    if (roleErr ?? rowErr) throw roleErr ?? rowErr;
    if (!r || !row) {
      if (wantsNew) return { kind: "ready", props: { sceneId, role: "owner", isNew: true, initialName: "Untitled", folderId: folderParam } };
      return { kind: "missing" };
    }
    const meta: CachedMeta = { role: r as SceneRole, name: row.name, folderId: row.folder_id, appState: (row.app_state ?? {}) as Record<string, unknown>, doc: row.kind === "doc" };
    await kv.set(`meta:${sceneId}`, meta);
    return { kind: "ready", doc: meta.doc, props: { sceneId, role: meta.role, isNew: false, initialName: meta.name, folderId: meta.folderId, remoteAppState: meta.appState, remoteHome } };
  } catch {
    const meta = await kv.get<CachedMeta>(`meta:${sceneId}`);
    if (meta) {
      return { kind: "ready", doc: meta.doc, props: { sceneId, role: meta.role, isNew: false, initialName: meta.name, folderId: meta.folderId, remoteAppState: meta.appState } };
    }
    if (wantsNew) return { kind: "ready", props: { sceneId, role: "owner", isNew: true, initialName: "Untitled", folderId: folderParam } };
    return { kind: "offline-unknown" };
  }
}

/**
 * Keyed by board: with cacheComponents, Next keeps a visited route mounted (hidden) and reuses it,
 * so without the key a second board would inherit the first board's state.
 */
function BoardRoute() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  return <Board key={id} id={id} params={params} />;
}

type BoardState =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "offline-unknown" }
  | { kind: "ready"; pages: BoardPages; linkedPage: string | null; boardRole: SceneRole | null };

function Board({ id, params }: { id: string; params: URLSearchParams }) {
  const router = useRouter();
  const session = useSession();
  // Captured once per board: the URL loses "new=1" after the board opens.
  const [wantsNew] = useState(() => params.get("new") === "1");
  const [folderParam] = useState(() => params.get("folder"));
  const [state, setState] = useState<BoardState>({ kind: "loading" });

  useEffect(() => {
    if (session.status === "signed-out") router.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
  }, [session.status, router]);

  useEffect(() => {
    if (session.status !== "signed-in" || !UUID.test(id)) return;
    let cancelled = false;
    void resolveBoard(id, wantsNew, folderParam).then((r) => {
      if (cancelled) return;
      if (r === "offline") setState({ kind: "offline-unknown" });
      else if (!r) setState({ kind: "missing" });
      else setState({ kind: "ready", pages: r.pages, linkedPage: r.pageId, boardRole: ("boardRole" in r ? r.boardRole : null) ?? (r.pages.board ? "owner" : null) });
    });
    return () => {
      cancelled = true;
    };
  }, [session, id, wantsNew, folderParam]);

  useEffect(() => {
    // Drop "new=1" once the board exists, so a reload doesn't depend on it.
    if (state.kind === "ready" && wantsNew) history.replaceState(null, "", `/board?id=${id}`);
  }, [state.kind, wantsNew, id]);

  if (!UUID.test(id)) return <Splash title="This board link is incomplete" action={{ href: "/", label: "Go to your boards" }} />;
  if (session.status !== "signed-in" || state.kind === "loading") return <Splash busy title="Opening board…" />;
  if (state.kind === "missing") return <Missing guest={isGuest(session.session)} />;
  if (state.kind === "offline-unknown") return <OfflineUnknown />;

  const { pages } = state;
  // Any page id is fine here: pages added since the board opened aren't in the first list, and the
  // server decides whether you may open it.
  const asked = params.get("page");
  const pageId = (asked && UUID.test(asked) ? asked : null) ?? state.linkedPage ?? pages.boardId;
  const guest = isGuest(session.session);
  const name = guest ? (localStorage.getItem("drawlith:guest-name") ?? "Guest") : displayName(session.session);
  const boardRole = state.boardRole;
  // A guest's own board (a draft on this device) is a single page; pages need the server.
  const draft = guest && boardRole === "owner";
  const canEditPages = (boardRole === "owner" || boardRole === "editor") && !draft;
  return (
    <PagesProvider
      initial={pages}
      currentId={pageId}
      canEdit={canEditPages}
      isOwner={boardRole === "owner" && !draft}
    >
      <PageView
        key={pageId}
        pageId={pageId}
        boardId={pages.boardId}
        wantsNew={wantsNew && pageId === id}
        folderParam={folderParam}
        me={{ userId: session.session.user.id, name, isGuest: guest }}
      />
    </PagesProvider>
  );
}

function PageView({ pageId, boardId, wantsNew, folderParam, me }: { pageId: string; boardId: string; wantsNew: boolean; folderParam: string | null; me: BoardEditorProps["me"] }) {
  const [state, setState] = useState<Resolved>({ kind: "loading" });
  useEffect(() => {
    let cancelled = false;
    void resolvePage(pageId, wantsNew, folderParam).then((r) => !cancelled && setState(r));
    return () => {
      cancelled = true;
    };
  }, [pageId, wantsNew, folderParam]);

  // Switching pages: a plain sheet while the next one loads, not a splash screen.
  if (state.kind === "loading") return <div aria-busy="true" className="fixed inset-0 bg-paper" />;
  if (state.kind === "missing") return <Missing guest={me.isGuest} />;
  if (state.kind === "offline-unknown") return <OfflineUnknown />;
  if (state.doc) return <DocEditor pageId={pageId} boardId={boardId} role={state.props.role} me={me} />;
  return (
    <BoardEditor
      {...state.props}
      boardId={boardId}
      me={me}
      onRename={(next) => void renameScene(boardId, next).catch(() => {})}
    />
  );
}

function Missing({ guest }: { guest: boolean }) {
  return (
    <Splash title="This board isn't available" action={guest ? undefined : { href: "/", label: "Go to your boards" }}>
      It may have been deleted or moved to the trash, or your access was removed.
    </Splash>
  );
}

function OfflineUnknown() {
  return (
    <Splash title="You're offline" action={{ href: "/", label: "Go to your boards" }}>
      This board hasn&apos;t been opened on this device yet, so it isn&apos;t available offline.
    </Splash>
  );
}

export default function BoardPage() {
  return (
    <Suspense fallback={<Splash busy title="Opening board…" />}>
      <BoardRoute />
    </Suspense>
  );
}
