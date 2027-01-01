"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import type { BoardEditorProps } from "@/features/editor/board-editor";
import { askPage, resolveBoard, resolvePage, type BoardState, type Resolved } from "@/features/pages/open-board";
import { PagesProvider } from "@/features/pages/pages-context";
import { renameScene } from "@/features/scenes/api";
import { displayName, isGuest, useSession } from "@/lib/session";
import { Opening, Splash } from "@/ui/splash";

// Excalidraw touches window at import time, so it is never server-rendered.
const loadEditor = () => import("@/features/editor/board-editor");
const BoardEditor = dynamic(loadEditor, { ssr: false, loading: () => <Opening /> });

const DocEditor = dynamic(() => import("@/features/docs/doc-editor"), {
  ssr: false,
  loading: () => <Opening />,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Keyed by board: with cacheComponents, Next keeps a visited route mounted (hidden) and reuses it,
 * so without the key a second board would inherit the first board's state.
 */
function BoardRoute() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const session = useSession();
  // Nothing one account opened stays up for the next.
  const user = session.status === "signed-in" ? session.session.user.id : "";
  return <Board key={`${id}:${user}`} id={id} params={params} />;
}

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

  const userId = session.status === "signed-in" ? session.session.user.id : null;
  const [firstPage] = useState(() => params.get("page"));
  useEffect(() => {
    if (!userId || !UUID.test(id)) return;
    let cancelled = false;
    // The editor's code and the page asked for load while the board is looked up, not after.
    void loadEditor().catch(() => {});
    if (firstPage && UUID.test(firstPage)) void askPage(firstPage).catch(() => {});
    void resolveBoard(id, wantsNew, folderParam, (s) => !cancelled && setState(s));
    return () => {
      cancelled = true;
    };
  }, [userId, id, firstPage, wantsNew, folderParam]);

  useEffect(() => {
    // Drop "new=1" once the board exists, so a reload doesn't depend on it.
    if (state.kind === "ready" && wantsNew) history.replaceState(null, "", `/board?id=${id}`);
  }, [state.kind, wantsNew, id]);

  if (!UUID.test(id)) return <Splash title="This board link is incomplete" action={{ href: "/", label: "Go to your boards" }} />;
  if (session.status !== "signed-in" || state.kind === "loading") return <Opening />;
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
    void resolvePage(pageId, wantsNew, folderParam, (s) => !cancelled && setState(s));
    return () => {
      cancelled = true;
    };
  }, [pageId, wantsNew, folderParam]);

  if (state.kind === "loading") return <Opening />;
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
    <Suspense fallback={<Opening />}>
      <BoardRoute />
    </Suspense>
  );
}
