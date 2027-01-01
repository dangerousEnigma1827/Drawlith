"use client";

import type { Session } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { setLocalUser } from "@/lib/local/db";
import { supabase } from "@/lib/supabase/client";
import { pullPreferences } from "@/lib/preferences";

export type SessionState = { status: "loading" } | { status: "signed-out" } | { status: "signed-in"; session: Session };

/**
 * The session as kept in this browser. supabase-js reports none while an expired one can't be renewed
 * (offline, server busy), but it only removes it from here once it is really over.
 */
function storedSession(): Session | null {
  try {
    const project = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0];
    return JSON.parse(localStorage.getItem(`sb-${project}-auth-token`) ?? "null") as Session | null;
  } catch {
    return null;
  }
}

/** Saving a preference, and coming back to the tab, report the session again. Boards are opened by it, so it stays the same object. */
const sameSession = (a: Session, b: Session) => a.access_token === b.access_token && a.user.id === b.user.id && a.user.email === b.user.email && displayName(a) === displayName(b);

/** One session for every page of the app: moving between them asks nobody again. */
let state: SessionState = { status: "loading" };
const listeners = new Set<() => void>();
let started = false;

function apply(session: Session | null) {
  const was = state;
  const before = was.status === "signed-in" ? was.session.user : null;
  if (session) setLocalUser(session.user.id);
  state = !session ? { status: "signed-out" } : was.status === "signed-in" && sameSession(was.session, session) ? was : { status: "signed-in", session };
  // Preferences set on another device arrive with the account; coming back to the tab asks again by itself.
  if (was.status === "loading" || before?.id !== session?.user.id) void pullPreferences(session && !session.user.is_anonymous ? session.user.id : null);
  if (state !== was) listeners.forEach((l) => l());
}

/** What this browser kept is used at once, so it works offline. Whether it still holds is the server's to say, on every request. */
function start() {
  started = true;
  const kept = storedSession();
  // None kept may still mean one is arriving with the address (a sign-in link).
  if (kept?.user) apply(kept);
  const { auth } = supabase();
  auth.getSession().then(({ data }) => apply(data.session ?? storedSession()));
  auth.onAuthStateChange((event, session) => apply(event === "SIGNED_OUT" ? null : (session ?? storedSession())));
}
const read = () => {
  if (!started) start();
  return state;
};
const LOADING: SessionState = { status: "loading" };

export function useSession(): SessionState {
  return useSyncExternalStore(
    (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    read,
    () => LOADING,
  );
}

export function displayName(session: Session): string {
  const meta = session.user.user_metadata as { display_name?: string; full_name?: string } | undefined;
  return meta?.display_name || meta?.full_name || session.user.email?.split("@")[0] || "Guest";
}

export function isGuest(session: Session) {
  return session.user.is_anonymous === true;
}
