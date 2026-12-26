"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { GawiLockup } from "@/components/brand/gawi-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "./auth-form";

/** Second step of sign-in: a code from the authenticator app, or one of the backup codes. */
export function TwoFactorForm() {
  const next = useSearchParams().get("next");
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code")).replace(/\s+/g, "");
    setPending(true);
    setError(null);
    const { error } = backup
      ? await authClient.twoFactor.verifyBackupCode({ code })
      : await authClient.twoFactor.verifyTotp({ code });
    setPending(false);
    if (error) {
      if (error.status === 429)
        return setError("Too many wrong codes. Sign-in is locked for 15 minutes; try again after that.");
      // The sign-in attempt expired or used up its 5 tries: start again from the password.
      if (
        /TOO_MANY_ATTEMPTS|INVALID_TWO_FACTOR_COOKIE/.test(error.code ?? "") ||
        /cookie|session/i.test(error.message ?? "")
      )
        return setError("That sign-in attempt has ended. Go back and enter your password again.");
      return setError(error.message ?? "That code didn't work. Try again.");
    }
    // A full load into the app: no state from the signed-out pages carries over, and a client-side refresh here
    // would re-request the auth pages' segments at the new URL (404s in production).
    window.location.replace(safeNext(next));
  }

  return (
    <div className="w-full">
      <div className="mb-8">
        <GawiLockup size={30} />
      </div>
      <h1 className="font-semibold text-2xl tracking-tight">Two-step sign-in</h1>
      <p className="mt-1 text-muted-foreground text-sm">
        {backup
          ? "Enter one of the backup codes you saved. Each one works once."
          : "Enter the 6-digit code from your authenticator app."}
      </p>
      <form key={backup ? "backup" : "app"} onSubmit={onSubmit} className="mt-6 grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="code">{backup ? "Backup code" : "Code"}</Label>
          <Input
            id="code"
            name="code"
            autoComplete="one-time-code"
            placeholder={backup ? "abcde-fghij" : "123456"}
            inputMode={backup ? "text" : "numeric"}
            pattern={backup ? undefined : "[0-9 ]{6,7}"}
            maxLength={backup ? 32 : 7}
            autoFocus
            required
            className="font-mono tracking-widest"
          />
        </div>
        {error && (
          <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-destructive text-sm">
            {error}
          </p>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Checking…" : "Continue"}
        </Button>
      </form>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-sm">
        <button
          type="button"
          className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          onClick={() => {
            setBackup((b) => !b);
            setError(null);
          }}
        >
          {backup ? "Use the authenticator app instead" : "Use a backup code"}
        </button>
        <Link
          href="/sign-in"
          className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          Back to sign in
        </Link>
      </div>
    </div>
  );
}
