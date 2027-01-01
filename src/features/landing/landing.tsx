"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { LocalScene } from "@/features/sync/scene-sync";
import type { SyncElement } from "@/features/sync/merge";
import { newBoardUrl } from "@/lib/new-board";
import { guestDrafts, sceneStore, setLocalUser } from "@/lib/local/db";
import { isGuest, type SessionState } from "@/lib/session";
import { supabase } from "@/lib/supabase/client";
import { Button } from "@/ui/button";
import { DemoSheet, toElements, type DemoStroke } from "./demo-sheet";
import { SiteFooter, SiteHeader } from "./site-chrome";

/**
 * The front door for anyone without an account: one line about what Drawlith is, one way in, and
 * the board itself, ready to draw on. Starting signs you in as a guest; your boards stay on this
 * device until you sign in, and then they move into your account.
 */
export function Landing({ session }: { session: SessionState }) {
  const router = useRouter();
  const [strokes, setStrokes] = useState<DemoStroke[]>([]);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guest = session.status === "signed-in" && isGuest(session.session);

  // A guest who comes back picks up their last board.
  useEffect(() => {
    if (!guest) return;
    let alive = true;
    void guestDrafts().then((ids) => alive && setDraft(ids[0] ?? null));
    return () => {
      alive = false;
    };
  }, [guest]);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const sb = supabase();
      let current = (await sb.auth.getSession()).data.session;
      if (!current) {
        const { data, error } = await sb.auth.signInAnonymously();
        if (error || !data.session) throw new Error("Couldn't start a board right now. Check your connection and try again.");
        current = data.session;
      }
      if (!current.user.is_anonymous) return router.push("/");
      setLocalUser(current.user.id);
      if (!strokes.length && draft) return router.push(`/board?id=${draft}`);
      const id = crypto.randomUUID();
      if (strokes.length) {
        const scene: LocalScene = {
          id,
          name: "Untitled",
          folderId: null,
          elements: toElements(strokes) as unknown as SyncElement[],
          appState: {},
          cursor: 0,
          synced: {},
          createdRemotely: false,
          updatedAt: Date.now(),
        };
        await sceneStore.save(scene);
      }
      router.push(newBoardUrl(null, id));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const note = strokes.length ? "Your sketch comes with you." : draft ? "Your last board is waiting." : "No account needed.";
  return (
    <div className="landing flex min-h-dvh flex-col bg-table">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col px-5 sm:px-8">
        <section className="grid items-end gap-x-16 gap-y-6 pt-[clamp(32px,8vh,96px)] pb-[clamp(32px,5.5vh,56px)] md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <h1 className="display text-[clamp(42px,6vw,80px)] leading-[0.94] tracking-[-0.03em] text-balance">Draw it out, together.</h1>
          <div className="md:pb-2">
            <p className="max-w-[42ch] text-[17px] leading-[27px] text-pretty text-muted">
              Drawlith is a whiteboard with documents built in. It opens instantly, works offline, and syncs live with anyone you
              invite.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Button variant="primary" size="lg" onClick={() => void start()} disabled={busy} className="h-12 rounded-[10px] px-6 text-[16px]">
                {busy ? "Opening…" : draft && !strokes.length ? "Continue drawing" : "Start drawing"}
              </Button>
              <span className="text-[14px] text-muted" aria-live="polite">
                {note}
              </span>
            </div>
            {error && (
              <p role="alert" className="mt-3 text-[14px] text-danger">
                {error}
              </p>
            )}
          </div>
        </section>
        <div className="flex min-h-[380px] flex-1 flex-col pb-2 sm:min-h-[460px]">
          <DemoSheet strokes={strokes} onStrokes={setStrokes} />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
