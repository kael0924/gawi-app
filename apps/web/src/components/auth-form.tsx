"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { GawiLockup } from "@/components/brand/gawi-mark";
import { PasswordInput } from "@/components/common/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";

/** The server's minimum (Better Auth emailAndPassword.minPasswordLength). */
export const PASSWORD_MIN = 10;

/** Only same-site paths. Resolves with the browser's URL parser so tricks like "/\t/evil.com" can't escape. */
export function safeNext(next: string | null) {
  if (!next?.startsWith("/")) return "/today";
  try {
    const u = new URL(next, window.location.origin);
    if (u.origin !== window.location.origin || u.pathname.startsWith("//")) return "/today";
    return u.pathname + u.search + u.hash;
  } catch {
    return "/today";
  }
}

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const signUp = mode === "sign-up";

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email"));
    const password = String(f.get("password"));
    setPending(true);
    setError(null);
    const { data, error } = signUp
      ? await authClient.signUp.email({ email, password, name: String(f.get("name")) })
      : await authClient.signIn.email({ email, password });
    setPending(false);
    if (error) return setError(error.message ?? "That didn't work. Try again.");
    // Two-step sign-in is on: no session yet, a code comes first.
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect)
      return router.push(next ? `/two-factor?next=${encodeURIComponent(next)}` : "/two-factor");
    // A full load into the app: no state from the signed-out pages carries over, and a client-side refresh here
    // would re-request the auth pages' segments at the new URL (404s in production).
    window.location.replace(safeNext(next));
  }

  return (
    <div className="w-full">
      <div className="mb-8">
        <GawiLockup size={30} />
      </div>
      <h1 className="font-semibold text-2xl tracking-tight">{signUp ? "Create your account" : "Welcome back"}</h1>
      <p className="mt-1 text-muted-foreground text-sm">
        {signUp ? "Your private Personal workspace is set up for you." : "Sign in to pick up where you left off."}
      </p>
      <form onSubmit={onSubmit} className="mt-6 grid gap-4">
        {signUp && (
          <div className="grid gap-2">
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" autoComplete="name" placeholder="Your name" required />
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
        </div>
        <div className="grid gap-2">
          <div className="flex items-baseline justify-between gap-2">
            <Label htmlFor="password">Password</Label>
            {!signUp && (
              <Link
                href="/forgot-password"
                className="text-muted-foreground text-sm underline-offset-4 hover:text-foreground hover:underline"
              >
                Forgot password?
              </Link>
            )}
          </div>
          <PasswordInput
            id="password"
            name="password"
            minLength={signUp ? PASSWORD_MIN : undefined}
            autoComplete={signUp ? "new-password" : "current-password"}
            required
          />
          {signUp && <p className="text-muted-foreground text-xs">At least {PASSWORD_MIN} characters.</p>}
        </div>
        {error && (
          <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-destructive text-sm">
            {error}
          </p>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Please wait…" : signUp ? "Create account" : "Sign in"}
        </Button>
      </form>
      <p className="mt-6 text-muted-foreground text-sm">
        {signUp ? "Already have an account? " : "New to Gawi? "}
        <Link
          className="font-medium text-foreground underline underline-offset-4"
          href={signUp ? "/sign-in" : "/sign-up"}
        >
          {signUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}
