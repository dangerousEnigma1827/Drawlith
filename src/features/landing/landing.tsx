"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { LocalScene } from "@/features/sync/scene-sync";
import type { SyncElement } from "@/features/sync/merge";
import { guestDrafts, sceneStore, setLocalUser } from "@/lib/local/db";
import { isGuest, type SessionState } from "@/lib/session";
import { supabase } from "@/lib/supabase/client";
import { Button } from "@/ui/button";
import { DemoSheet, toElements, type DemoStroke } from "./demo-sheet";
import { boardSurface, SiteCorners, SiteFooter } from "./site-chrome";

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
      router.push(`/board?id=${id}&new=1`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const note = strokes.length ? "Your sketch comes with you." : draft ? "Your last board is waiting." : "No account needed.";
  return (
    <div className={`landing relative flex min-h-dvh flex-col overflow-hidden ${boardSurface}`}>
      <SiteCorners place="Launch plan" presence />
      <main className="pointer-events-none relative z-10 flex flex-1 flex-col">
        <section className="px-5 pt-[clamp(28px,8vh,96px)] sm:px-10 lg:px-[clamp(40px,5vw,88px)]">
          {/* The headline is an element on the board, and it's the one you have selected. */}
          <div className="relative w-fit max-w-full">
            <span aria-hidden="true" className="selection-frame pointer-events-none absolute -inset-x-4 -inset-y-2.5 max-lg:hidden">
              <i />
              <i />
              <i />
              <i />
            </span>
            <h1 className="display text-[clamp(44px,6.2vw,92px)] leading-[0.94] tracking-[-0.035em] text-balance">Draw it out, together.</h1>
          </div>
          <p className="mt-[clamp(20px,3vh,32px)] max-w-[44ch] text-[clamp(16px,1.25vw,18px)] leading-[1.55] text-muted">
            A whiteboard with documents built in. It opens instantly, works offline, and syncs live with anyone you invite.
          </p>
          <div className="pointer-events-auto mt-7 flex w-fit flex-wrap items-center gap-x-5 gap-y-3">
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
        </section>
        <DemoSheet
          strokes={strokes}
          onStrokes={setStrokes}
          className="pointer-events-auto relative mt-6 min-h-[380px] flex-1 lg:absolute lg:inset-0 lg:z-[-1] lg:mt-0 lg:min-h-0"
        />
      </main>
      <SiteFooter className="relative z-10 lg:pointer-events-none lg:absolute lg:inset-x-0 lg:bottom-0 lg:py-6 lg:[&_a]:pointer-events-auto" />
    </div>
  );
}
