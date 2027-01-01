"use client";

import { Suspense, useEffect, useSyncExternalStore } from "react";
import { Dashboard } from "@/features/scenes/dashboard";
import { Landing } from "@/features/landing/landing";
import { isGuest, useSession } from "@/lib/session";
import { Splash } from "@/ui/splash";

/** Set before paint (layout.tsx) when this browser holds an account session. */
const hasAccount = () => document.documentElement.dataset.account !== undefined;

function Home() {
  const session = useSession();
  const account = session.status === "signed-in" && !isGuest(session.session);
  const expectAccount = useSyncExternalStore(
    () => () => {},
    hasAccount,
    () => false,
  );
  useEffect(() => {
    // The session turned out to be gone (signed out, or expired): show the landing from now on.
    if (session.status !== "loading" && !account) delete document.documentElement.dataset.account;
  }, [session.status, account]);

  if (account) return <Dashboard key={session.session.user.id} userId={session.session.user.id} email={session.session.user.email ?? ""} />;
  if (session.status === "loading" && expectAccount) return <Splash busy title="Loading your boards…" />;
  return <Landing session={session} />;
}

export default function Page() {
  return (
    <Suspense fallback={<Landing session={{ status: "loading" }} />}>
      <Home />
    </Suspense>
  );
}
