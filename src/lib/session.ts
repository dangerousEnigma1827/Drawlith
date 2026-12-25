"use client";

import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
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

/** Reads the session from localStorage first, so it works offline. */
export function useSession(): SessionState {
  const [state, setState] = useState<SessionState>({ status: "loading" });
  useEffect(() => {
    const sb = supabase();
    const apply = (session: Session | null) => {
      if (session) setLocalUser(session.user.id);
      // Preferences set on another device arrive with the account.
      if (session && !session.user.is_anonymous) void pullPreferences();
      setState(session ? { status: "signed-in", session } : { status: "signed-out" });
    };
    sb.auth.getSession().then(({ data }) => apply(data.session ?? storedSession()));
    const { data } = sb.auth.onAuthStateChange((event, session) => apply(event === "SIGNED_OUT" ? null : (session ?? storedSession())));
    return () => data.subscription.unsubscribe();
  }, []);
  return state;
}

export function displayName(session: Session): string {
  const meta = session.user.user_metadata as { display_name?: string; full_name?: string } | undefined;
  return meta?.display_name || meta?.full_name || session.user.email?.split("@")[0] || "Guest";
}

export function isGuest(session: Session) {
  return session.user.is_anonymous === true;
}
