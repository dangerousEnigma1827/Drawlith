"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useSession } from "@/lib/session";
import { Button, Field } from "@/ui/button";
import { Wordmark } from "@/ui/wordmark";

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
    <main className="grid min-h-dvh place-items-center px-6">
      <div className="w-full max-w-sm">
        <Wordmark className="mb-10" />
        {step === "email" ? (
          <form onSubmit={sendCode} className="space-y-4">
            <h1 className="text-2xl font-semibold tracking-tight">Sign in or create an account</h1>
            <p className="text-pencil">We'll email you a one-time code. No password to remember.</p>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Email</span>
              <Field type="email" required autoFocus autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <Button type="submit" variant="primary" className="w-full justify-center" disabled={busy}>
              {busy ? "Sending…" : "Email me a code"}
            </Button>
          </form>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            <h1 className="text-2xl font-semibold tracking-tight">Check your email</h1>
            <p className="text-pencil">
              Enter the code we sent to <span className="font-medium text-graphite">{email}</span>.
            </p>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Code</span>
              <Field
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                autoFocus
                maxLength={10}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                className="tracking-[0.3em]"
              />
            </label>
            <Button type="submit" variant="primary" className="w-full justify-center" disabled={busy || code.length < 6}>
              {busy ? "Checking…" : "Sign in"}
            </Button>
            <Button className="w-full justify-center" onClick={() => setStep("email")}>
              Use a different email
            </Button>
          </form>
        )}
        {error && (
          <p role="alert" className="mt-4 text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
