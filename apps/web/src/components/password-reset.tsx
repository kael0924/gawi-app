"use client";
// Forgot password and choosing a new one, in the same joined card as sign-in and sign-up. The envelope fills as the
// email is typed and opens once the link is on its way; the padlock fills with the new password's strength and its
// shackle lights when both copies match.
import { motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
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
import { GREENS, PixelArt, squaresIn } from "@/components/auth/pixel-art";
import { PASSWORD_MIN } from "@/components/auth-form";
import { PasswordInput } from "@/components/common/password-input";
import { strength } from "@/components/sign-up-flow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAIL = squaresIn("mail");
const linkClass = "font-medium text-foreground underline underline-offset-4";

const SignInCorner = ({ lead }: { lead: string }) => (
  <>
    <span className="hidden sm:inline">{lead} </span>
    <Link href="/sign-in" className={linkClass}>
      Sign in
    </Link>
  </>
);

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [shake, setShake] = useState(0);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const value = email.trim();
    if (!EMAIL.test(value)) {
      setShake((s) => s + 1);
      return setError("That email doesn't look right yet.");
    }
    setPending(true);
    setError(null);
    const { error } = await authClient.requestPasswordReset({ email: value, redirectTo: "/reset-password" });
    setPending(false);
    // The answer is the same whether or not the email has an account; only real failures (rate limit) show.
    if (error) {
      setShake((s) => s + 1);
      return setError(error.message ?? "That didn't work. Try again in a minute.");
    }
    setSentTo(value);
  }

  const lit = Math.round(MAIL * Math.min(1, email.trim().length / 14));
  const art = (small?: boolean) =>
    sentTo ? (
      <PixelArt name="open" small={small} isOn={() => true} />
    ) : (
      <PixelArt name="mail" small={small} busy={pending} shake={shake} isOn={({ i }) => i < lit} />
    );
  const caption = sentTo
    ? "On its way. The link works for one hour."
    : pending
      ? "Sending…"
      : "It happens. One link by email and you're back.";

  return (
    <AuthShell
      corner={<SignInCorner lead="Remembered it?" />}
      art={art()}
      smallArt={art(true)}
      caption={caption}
      captionKey={caption}
    >
      {sentTo ? (
        <div className="grid gap-5">
          <AuthHeading>Check your inbox.</AuthHeading>
          <p className="text-lg text-muted-foreground">
            If there's a Gawi account for <span className="font-medium text-foreground">{sentTo}</span>, a link to
            choose a new password is on its way.
          </p>
          <p className="text-muted-foreground text-sm">Nothing after a few minutes? Check spam, or send it again.</p>
          <div className="flex flex-wrap gap-2.5">
            <Button asChild className={AUTH_BUTTON}>
              <Link href="/sign-in">Back to sign in</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              className={cn(AUTH_BUTTON, "px-5")}
              onClick={() => {
                setSentTo(null);
                setError(null);
              }}
            >
              Use another email
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="grid gap-5" noValidate>
          <AuthHeading>Reset your password.</AuthHeading>
          <p className="text-lg text-muted-foreground">Enter your email and we'll send a link to choose a new one.</p>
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
          {error && <AuthError>{error}</AuthError>}
          <div>
            <Button
              type="submit"
              disabled={pending}
              className={cn(AUTH_BUTTON, !EMAIL.test(email.trim()) && "opacity-50")}
            >
              {pending ? "Sending…" : "Send reset link"}
            </Button>
          </div>
          <AuthAssure>We give the same answer for any email, so no one can check who has an account.</AuthAssure>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordForm() {
  const params = useSearchParams();
  const token = params.get("token");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [shake, setShake] = useState(0);
  const score = strength(password);
  const long = password.length >= PASSWORD_MIN;
  const match = long && confirm === password;
  const expired = !token || Boolean(params.get("error"));

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || !token) return;
    if (!long) {
      setShake((s) => s + 1);
      return setError(`${PASSWORD_MIN - password.length} more characters to go.`);
    }
    if (confirm !== password) {
      setShake((s) => s + 1);
      return setError("The two passwords don't match.");
    }
    setPending(true);
    setError(null);
    const { error } = await authClient.resetPassword({ newPassword: password, token });
    setPending(false);
    if (error) {
      setShake((s) => s + 1);
      return setError(
        error.code === "INVALID_TOKEN"
          ? "This link has expired or was already used. Send yourself a new one."
          : (error.message ?? "That didn't work. Try again."),
      );
    }
    setDone(true);
  }

  const art = (small?: boolean) =>
    done ? (
      <PixelArt name="g" small={small} isOn={() => true} />
    ) : expired ? (
      <PixelArt name="mail" small={small} isOn={() => false} />
    ) : (
      <PixelArt
        name="lock"
        small={small}
        busy={pending}
        shake={shake}
        isOn={({ r, ch }) => (ch === "o" ? match : r >= 8 - score)}
      />
    );
  const caption = done
    ? "New key, same squares."
    : expired
      ? "Reset links work once, for one hour."
      : match
        ? "Locked tight. Both match."
        : long
          ? "Now type it once more."
          : "The lock fills as the password gets stronger.";

  return (
    <AuthShell
      corner={<SignInCorner lead={done ? "All set?" : "Remembered it?"} />}
      art={art()}
      smallArt={art(true)}
      caption={caption}
      captionKey={caption}
    >
      {expired ? (
        <div className="grid gap-5">
          <AuthHeading>This link has expired.</AuthHeading>
          <p className="text-lg text-muted-foreground">
            Reset links work once, for one hour. Send yourself a fresh one.
          </p>
          <div>
            <Button asChild className={AUTH_BUTTON}>
              <Link href="/forgot-password">Send a new link</Link>
            </Button>
          </div>
        </div>
      ) : done ? (
        <div className="grid gap-5">
          <AuthHeading>Password changed.</AuthHeading>
          <p className="text-lg text-muted-foreground">
            You were signed out everywhere else. Sign in with your new password.
          </p>
          <div>
            <Button asChild className={AUTH_BUTTON}>
              <Link href="/sign-in">Sign in</Link>
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="grid gap-5" noValidate>
          <AuthHeading>Choose a new password.</AuthHeading>
          <p className="text-lg text-muted-foreground">Ten characters or more. A short sentence works well.</p>
          <PasswordInput
            id="password"
            name="password"
            aria-label="New password"
            autoComplete="new-password"
            placeholder="New password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={AUTH_PASSWORD}
          />
          <div className="flex items-center gap-3" aria-live="polite">
            <div className="flex gap-1.5" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <motion.span
                  key={i}
                  animate={{ scaleY: i < score ? 1 : 0.6 }}
                  style={i < score ? { backgroundColor: GREENS[i] } : undefined}
                  className={cn("h-2 w-9 rounded-sm transition-colors duration-300", i >= score && "bg-muted")}
                />
              ))}
            </div>
            <span className="text-muted-foreground text-sm">
              {!password
                ? `At least ${PASSWORD_MIN} characters`
                : !long
                  ? `${PASSWORD_MIN - password.length} more to go`
                  : ["", "Okay", "Good", "Strong", "Very strong"][score]}
            </span>
          </div>
          <PasswordInput
            id="confirm"
            name="confirm"
            aria-label="Type it again"
            autoComplete="new-password"
            placeholder="Type it again"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={AUTH_PASSWORD}
          />
          {error && <AuthError>{error}</AuthError>}
          <div>
            <Button type="submit" disabled={pending} className={cn(AUTH_BUTTON, !match && "opacity-50")}>
              {pending ? "Saving…" : "Change password"}
            </Button>
          </div>
          <AuthAssure>You'll be signed out on your other devices, so only you stay signed in.</AuthAssure>
        </form>
      )}
    </AuthShell>
  );
}
