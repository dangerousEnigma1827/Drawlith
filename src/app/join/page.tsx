"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { displayName, useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase/client";
import { Button, Field } from "@/ui/button";
import { Splash } from "@/ui/splash";
import { Wordmark } from "@/ui/wordmark";

const NAME_KEY = "drawlith:guest-name";

async function redeem(token: string, name: string | null) {
  const { data, error } = await supabase().rpc("redeem_share_link", { p_token: token, p_display_name: name ?? undefined });
  if (error || !data?.[0]) throw new Error("This link doesn't work anymore. Ask the owner for a new one.");
  return data[0].scene_id as string;
}

export default function JoinPage() {
  const router = useRouter();
  const session = useSession();
  // The token is in the URL hash, which only exists in the browser.
  const token = useSyncExternalStore(
    () => () => {},
    () => location.hash.slice(1),
    () => null,
  );
  const [name, setName] = useState(() => (typeof window === "undefined" ? "" : (localStorage.getItem(NAME_KEY) ?? "")));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Signed-in users (owner, or a guest who joined before) go straight in.
  const knownName =
    session.status === "signed-in"
      ? session.session.user.is_anonymous
        ? typeof window === "undefined"
          ? null
          : localStorage.getItem(NAME_KEY)
        : displayName(session.session)
      : null;
  const autoJoin = !!token && !!knownName && !error;
  useEffect(() => {
    if (!token || !knownName) return;
    let alive = true;
    redeem(token, knownName)
      .then((id) => alive && router.replace(`/board?id=${id}`))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [token, knownName, router]);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    const clean = name.trim().slice(0, 60);
    if (!clean) return;
    setBusy(true);
    setError(null);
    localStorage.setItem(NAME_KEY, clean);
    try {
      if (session.status !== "signed-in") {
        const { error } = await supabase().auth.signInAnonymously({ options: { data: { display_name: clean } } });
        if (error) throw new Error("Couldn't join right now. Check your connection and try again.");
      }
      router.replace(`/board?id=${await redeem(token, clean)}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (token === "") return <Splash title="This share link is incomplete">Ask the owner to send it again.</Splash>;
  if (token === null || session.status === "loading" || autoJoin) return <Splash title="Opening board…" />;

  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <form onSubmit={join} className="w-full max-w-sm space-y-4">
        <Wordmark className="mb-8" />
        <h1 className="text-2xl font-semibold tracking-tight">You've been invited to a board</h1>
        <p className="text-pencil">Choose the name others will see next to your cursor. No account needed.</p>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Your name</span>
          <Field required autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
        </label>
        <Button type="submit" variant="primary" className="w-full justify-center" disabled={busy || !name.trim()}>
          {busy ? "Joining…" : "Open board"}
        </Button>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </main>
  );
}
