"use client";

import { useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";
import { Dashboard } from "@/features/scenes/dashboard";
import { isGuest, useSession } from "@/lib/session";
import { Splash } from "@/ui/splash";

function Home() {
  const session = useSession();
  const router = useRouter();
  useEffect(() => {
    if (session.status === "signed-out") router.replace("/login");
  }, [session.status, router]);
  if (session.status !== "signed-in") return <Splash busy title="Loading your boards…" />;
  if (isGuest(session.session)) {
    return (
      <Splash title="You're signed in as a guest" action={{ href: "/login", label: "Sign in to keep your own boards" }}>
        Guests can open boards shared with them through a link.
      </Splash>
    );
  }
  return <Dashboard userId={session.session.user.id} email={session.session.user.email ?? ""} />;
}

export default function Page() {
  return (
    <Suspense fallback={<Splash busy title="Loading your boards…" />}>
      <Home />
    </Suspense>
  );
}
