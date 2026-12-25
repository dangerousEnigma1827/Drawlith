"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { adoptGuestDrafts } from "@/lib/local/db";
import { supabase } from "@/lib/supabase/client";
import { isGuest, useSession } from "@/lib/session";
import { Button, Field } from "@/ui/button";
import { AuthShell } from "@/ui/auth-shell";

/** Where to go after signing in: a path on this site from ?next=, never another origin. */
function nextPath() {
  const next = new URLSearchParams(location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : null;
}

export default function LoginPage() {
  const router = useRouter();
  const session = useSession();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  /** How many codes were sent: a second one is said. */
  const [sent, setSent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // While a code is being checked, verify() decides where to go once the guest's boards have moved.
  const verifying = useRef(false);
  const guest = session.status === "signed-in" && isGuest(session.session);

  useEffect(() => {
    if (session.status === "signed-in" && !session.session.user.is_anonymous && !verifying.current) router.replace(nextPath() ?? "/");
  }, [session, router]);

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase().auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: true, emailRedirectTo: `${location.origin}/` },
    });
    setBusy(false);
    if (error) {
      // supabase-js reports an unreachable server as a bare "Failed to fetch".
      const unreachable = /fetch|network/i.test(error.message);
      return setError(unreachable ? "Can't reach the Drawlith server. Check your connection and try again." : error.message);
    }
    setCode("");
    setSent((n) => n + 1);
    setStep("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    verifying.current = true;
    const sb = supabase();
    const before = (await sb.auth.getSession()).data.session;
    const guestId = before?.user.is_anonymous ? before.user.id : null;
    const { data, error } = await sb.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    if (error || !data.user) {
      verifying.current = false;
      setBusy(false);
      return setError("That code didn't work. Check it, or send a new one.");
    }
    // Boards drawn as a guest on this device become this account's; a failure leaves them where they were.
    if (guestId) await adoptGuestDrafts(guestId, data.user.id).catch(() => []);
    router.replace(nextPath() ?? "/");
  }

  return (
    <AuthShell note={guest ? "Your sketch moves in with you" : "Same boards on every device"} aside={step === "email" ? "a code, not a password" : "six digits, from your inbox"}>
      {step === "email" ? (
        <form onSubmit={sendCode}>
          <h1 className="display text-[30px] leading-9">Sign in</h1>
          <p className="mt-3 text-[15px] leading-[23px] text-muted">
            {guest
              ? "Keep your boards in an account and open them anywhere. What you drew on this device comes with you."
              : "We'll email you a six-digit code. No password, and new accounts start the same way."}
          </p>
          <label className="mt-8 block">
            <span className="mb-1.5 block text-[13px] font-medium">Email</span>
            <Field type="email" required autoFocus autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 text-[15px]" />
          </label>
          <Button type="submit" variant="primary" size="lg" className="mt-4 w-full" disabled={busy}>
            {busy ? "Sending…" : "Email me a code"}
          </Button>
          {!guest && (
            <p className="mt-6 border-t border-rule pt-5 text-[14px] text-muted">
              Just want to draw?{" "}
              <Link href="/" className="font-medium text-ink underline-offset-4 hover:underline">
                Start without an account
              </Link>
            </p>
          )}
        </form>
      ) : (
        <form onSubmit={verify}>
          <h1 className="display text-[30px] leading-9">Check your email</h1>
          <p className="mt-3 text-[15px] leading-[23px] text-muted">
            Enter the code sent to <span className="font-medium text-ink [overflow-wrap:anywhere]">{email}</span>.
          </p>
          <label className="mt-8 block">
            <span className="mb-1.5 block text-[13px] font-medium">Code</span>
            <Field
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              autoFocus
              maxLength={10}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="000000"
              className="h-14 text-center text-[26px] font-semibold tracking-[0.42em] tabular-nums placeholder:text-rule-strong"
            />
          </label>
          <Button type="submit" variant="primary" size="lg" className="mt-4 w-full" disabled={busy || code.length < 6}>
            {busy ? "Checking…" : "Sign in"}
          </Button>
          <div className="mt-3 flex flex-wrap justify-center gap-1">
            <Button variant="quiet" disabled={busy} onClick={() => void sendCode()}>
              Send a new code
            </Button>
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() => {
                setStep("email");
                setError(null);
                setSent(0);
              }}
            >
              Use a different email
            </Button>
          </div>
          <p role="status" className="mt-1 text-center text-[13px] text-muted">
            {sent > 1 && !busy && !error ? "A new code is on its way. Use the latest one." : ""}
          </p>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-4 flex gap-2 text-[13px] text-danger">
          {error}
        </p>
      )}
    </AuthShell>
  );
}
