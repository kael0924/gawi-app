"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";
import { PASSWORD_MIN } from "@/components/auth-form";
import { GawiLockup } from "@/components/brand/gawi-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";

function Frame({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <div className="w-full">
      <div className="mb-8">
        <GawiLockup size={30} />
      </div>
      <h1 className="font-semibold text-2xl tracking-tight">{title}</h1>
      <p className="mt-1 text-muted-foreground text-sm">{lead}</p>
      {children}
    </div>
  );
}

const linkClass = "font-medium text-foreground underline underline-offset-4";

function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-destructive-text text-sm">
      {children}
    </p>
  );
}

export function ForgotPasswordForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setPending(true);
    setError(null);
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
    setPending(false);
    // The answer is the same whether or not the email has an account; only real failures (rate limit) show.
    if (error) return setError(error.message ?? "That didn't work. Try again in a minute.");
    setSentTo(email);
  }

  if (sentTo)
    return (
      <Frame title="Check your email" lead={`If there's a Gawi account for ${sentTo}, a reset link is on its way.`}>
        <div className="mt-6 grid gap-3 text-muted-foreground text-sm">
          <p>The link works for one hour. If nothing arrives in a few minutes, check your spam folder.</p>
          <p>
            <Link className={linkClass} href="/sign-in">
              Back to sign in
            </Link>
          </p>
        </div>
      </Frame>
    );

  return (
    <Frame title="Reset your password" lead="Enter your email and we'll send you a link to choose a new password.">
      <form onSubmit={onSubmit} className="mt-6 grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" disabled={pending}>
          {pending ? "Please wait…" : "Send reset link"}
        </Button>
      </form>
      <p className="mt-6 text-muted-foreground text-sm">
        Remembered it?{" "}
        <Link className={linkClass} href="/sign-in">
          Sign in
        </Link>
      </p>
    </Frame>
  );
}

export function ResetPasswordForm() {
  const params = useSearchParams();
  const token = params.get("token");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  if (!token || params.get("error"))
    return (
      <Frame title="This link has expired" lead="Reset links work once, for one hour.">
        <p className="mt-6 text-sm">
          <Link className={linkClass} href="/forgot-password">
            Send a new link
          </Link>
        </p>
      </Frame>
    );

  if (done)
    return (
      <Frame title="Password changed" lead="You were signed out everywhere. Sign in with your new password.">
        <Button className="mt-6 w-full" asChild>
          <Link href="/sign-in">Sign in</Link>
        </Button>
      </Frame>
    );

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const newPassword = String(f.get("password"));
    if (newPassword !== String(f.get("confirm"))) return setError("The two passwords don't match.");
    setPending(true);
    setError(null);
    const { error } = await authClient.resetPassword({ newPassword, token: token! });
    setPending(false);
    if (error)
      return setError(
        error.code === "INVALID_TOKEN"
          ? "This link has expired or was already used. Send a new one from the sign-in page."
          : (error.message ?? "That didn't work. Try again."),
      );
    setDone(true);
  }

  return (
    <Frame title="Choose a new password" lead="You'll be signed out on your other devices.">
      <form onSubmit={onSubmit} className="mt-6 grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="password">New password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            minLength={PASSWORD_MIN}
            autoComplete="new-password"
            required
          />
          <p className="text-muted-foreground text-xs">At least {PASSWORD_MIN} characters.</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="confirm">Type it again</Label>
          <Input
            id="confirm"
            name="confirm"
            type="password"
            minLength={PASSWORD_MIN}
            autoComplete="new-password"
            required
          />
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" disabled={pending}>
          {pending ? "Please wait…" : "Change password"}
        </Button>
      </form>
    </Frame>
  );
}
