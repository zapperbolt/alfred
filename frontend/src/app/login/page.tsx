"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Email + one-time code (not a magic link): links open in the browser, not the installed app,
// so a code keeps the session inside the PWA.
export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!supabase) {
    return (
      <main className="mx-auto flex h-dvh max-w-sm flex-col justify-center gap-3 px-6 text-sm">
        <p>Sign-in isn&apos;t configured. Set the Supabase variables, or use the app in local dev mode.</p>
        <Button onClick={() => router.replace("/")}>Open Alfred</Button>
      </main>
    );
  }
  const auth = supabase.auth;

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) setError(error.message);
    else setStep("code");
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) setError(error.message);
    else router.replace("/");
  };

  return (
    <main className="mx-auto flex h-dvh w-full max-w-sm flex-col justify-center gap-6 px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Alfred</h1>
        <p className="text-sm text-muted-foreground">Speak your thoughts. Alfred files them in Notion.</p>
      </div>
      {step === "email" ? (
        <form onSubmit={sendCode} className="flex flex-col gap-3">
          <Input
            type="email"
            autoComplete="email"
            required
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} Email me a code
          </Button>
        </form>
      ) : (
        <form onSubmit={verify} className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">Enter the code sent to {email}.</p>
          <Input
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            placeholder="123456"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} Sign in
          </Button>
          <Button type="button" variant="ghost" onClick={() => setStep("email")}>
            Use a different email
          </Button>
        </form>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </main>
  );
}
