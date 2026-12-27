"use client";
import { useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import {
  AUTH_BUTTON,
  AUTH_INPUT,
  AUTH_PASSWORD,
  AuthAssure,
  AuthError,
  AuthHeading,
  AuthShell,
} from "@/components/auth/auth-shell";
import { PixelArt, squaresIn } from "@/components/auth/pixel-art";
// Sign-in, in the same joined card as sign-up. Email and password sit together (password managers fill both at
// once). The key on the right fills as you type, ripples while the details are checked, shakes when they don't
// match, and turns into the "g" as you're let in.
import { queueSplash } from "@/components/brand/splash";
import { PasswordInput } from "@/components/common/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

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

const KEY = squaresIn("key");

export function SignInForm() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const reduce = useReducedMotion();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [shake, setShake] = useState(0);

  // The key fills by column: the bow with the email, the blade with the password.
  const progress = 0.45 * Math.min(1, email.trim().length / 14) + 0.55 * Math.min(1, password.length / PASSWORD_MIN);
  const lit = Math.round(KEY * progress);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || done) return;
    setPending(true);
    setError(null);
    const { data, error } = await authClient.signIn.email({ email: email.trim(), password });
    setPending(false);
    if (error) {
      setShake((s) => s + 1);
      return setError(
        error.status === 429
          ? "Too many tries. Wait a few minutes, then try again."
          : error.status === 401 || /invalid/i.test(error.message ?? "")
            ? "That email and password don't match. Try again, or reset your password."
            : (error.message ?? "That didn't work. Try again."),
      );
    }
    // Two-step sign-in is on: no session yet, a code comes first.
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect)
      return router.push(next ? `/two-factor?next=${encodeURIComponent(next)}` : "/two-factor");
    setDone(true);
    queueSplash();
    // A full load into the app: no state from the signed-out pages carries over, and a client-side refresh here
    // would re-request the auth pages' segments at the new URL (404s in production).
    setTimeout(() => window.location.replace(safeNext(next)), reduce ? 0 : 550);
  }

  const art = (small?: boolean) =>
    done ? (
      <PixelArt name="g" small={small} isOn={() => true} />
    ) : (
      <PixelArt name="key" order="col" small={small} busy={pending} shake={shake} isOn={({ i }) => i < lit} />
    );
  const caption = done
    ? "Welcome back."
    : error
      ? "Not quite. The key didn't fit."
      : pending
        ? "Checking your key…"
        : password.length >= PASSWORD_MIN
          ? "Ready when you are."
          : email
            ? "Now your password."
            : "Your squares are right where you left them.";

  return (
    <AuthShell
      corner={
        <>
          <span className="hidden sm:inline">New to Gawi? </span>
          <Link href="/sign-up" className="font-medium text-foreground underline underline-offset-4">
            Create an account
          </Link>
        </>
      }
      art={art()}
      smallArt={art(true)}
      footer={
        <p className="flex gap-4 text-muted-foreground text-xs">
          <Link href="/privacy" className="hover:text-foreground">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-foreground">
            Terms
          </Link>
        </p>
      }
      caption={caption}
      captionKey={caption}
    >
      <form onSubmit={onSubmit} className="grid gap-5">
        <AuthHeading>{done ? "You're in." : "Welcome back."}</AuthHeading>
        <p className="text-lg text-muted-foreground">Sign in to pick up where you left off.</p>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          aria-label="Email"
          autoFocus
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={AUTH_INPUT}
        />
        <div className="grid gap-2">
          <PasswordInput
            id="password"
            name="password"
            aria-label="Password"
            autoComplete="current-password"
            placeholder="Password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={AUTH_PASSWORD}
          />
          <Link
            href="/forgot-password"
            className="justify-self-end text-muted-foreground text-sm underline-offset-4 hover:text-foreground hover:underline"
          >
            Forgot your password?
          </Link>
        </div>
        {error && <AuthError>{error}</AuthError>}
        <div>
          <Button
            type="submit"
            disabled={pending || done}
            className={cn(AUTH_BUTTON, (!email.trim() || !password) && "opacity-50")}
          >
            {pending ? "Checking…" : done ? "Opening Gawi…" : "Sign in"}
          </Button>
        </div>
        <AuthAssure>If two-step sign-in is on, we'll ask for your code next.</AuthAssure>
      </form>
    </AuthShell>
  );
}
