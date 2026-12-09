"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { displayName, useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase/client";
import { Button, Field } from "@/ui/button";
import { Splash } from "@/ui/splash";
import { AuthShell } from "@/ui/auth-shell";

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
  if (token === null || session.status === "loading" || autoJoin) return <Splash busy title="Opening board…" />;

  return (
    <AuthShell place="Invitation" aside="this name rides on your cursor">
      <form onSubmit={join}>
        <h1 className="display text-[28px] leading-9 font-semibold">You're invited to a board</h1>
        <p className="mt-2 text-[15px] leading-[22px] text-muted">Pick the name others see next to your cursor. You don't need an account.</p>
        <label className="mt-8 block">
          <span className="mb-1.5 block text-[13px] font-medium">Your name</span>
          <Field required autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" className="h-10 text-[15px]" />
        </label>
        <Button type="submit" variant="primary" size="lg" className="mt-4 w-full" disabled={busy || !name.trim()}>
          {busy ? "Joining…" : "Open board"}
        </Button>
        {error && (
          <p role="alert" className="mt-4 text-[13px] text-danger">
            {error}
          </p>
        )}
      </form>
    </AuthShell>
  );
}
