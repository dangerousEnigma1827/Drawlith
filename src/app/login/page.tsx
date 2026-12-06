"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useSession } from "@/lib/session";
import { Button, Field } from "@/ui/button";
import { AuthShell } from "@/ui/auth-shell";

export default function LoginPage() {
  const router = useRouter();
  const session = useSession();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session.status === "signed-in" && !session.session.user.is_anonymous) router.replace("/");
  }, [session, router]);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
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
    setStep("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) return setError("That code didn't work. Check it, or send a new one.");
    router.replace("/");
  }

  return (
    <AuthShell>
      {step === "email" ? (
        <form onSubmit={sendCode}>
          <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">Sign in</h1>
          <p className="mt-2 text-[15px] leading-[22px] text-muted">New here? The same step creates your account. We email you a one-time code; there's no password.</p>
          <label className="mt-8 block">
            <span className="mb-1.5 block text-[13px] font-medium">Email</span>
            <Field type="email" required autoFocus autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-10 text-[15px]" />
          </label>
          <Button type="submit" variant="primary" size="lg" className="mt-4 w-full" disabled={busy}>
            {busy ? "Sending…" : "Email me a code"}
          </Button>
        </form>
      ) : (
        <form onSubmit={verify}>
          <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">Check your email</h1>
          <p className="mt-2 text-[15px] leading-[22px] text-muted">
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
              className="h-12 text-[22px] font-semibold tracking-[0.35em]"
            />
          </label>
          <Button type="submit" variant="primary" size="lg" className="mt-4 w-full" disabled={busy || code.length < 6}>
            {busy ? "Checking…" : "Sign in"}
          </Button>
          <Button size="lg" className="mt-1 w-full" onClick={() => setStep("email")}>
            Use a different email
          </Button>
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
