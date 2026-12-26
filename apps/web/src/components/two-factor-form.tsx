"use client";
import { useReducedMotion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import {
  AUTH_BUTTON,
  AUTH_INPUT,
  AUTH_LEAD,
  AuthAssure,
  AuthError,
  AuthField,
  AuthHeading,
  AuthShell,
} from "@/components/auth/auth-shell";
import { PixelArt, squaresIn } from "@/components/auth/pixel-art";
// Second step of sign-in, in the same joined card: a code from the authenticator app (the phone fills digit by
// digit) or one of the backup codes (the shield).
import { queueSplash } from "@/components/brand/splash";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { safeNext } from "./auth-form";

const PHONE = squaresIn("phone");
const SHIELD = squaresIn("shield");

export function TwoFactorForm() {
  const next = useSearchParams().get("next");
  const reduce = useReducedMotion();
  const [backup, setBackup] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [shake, setShake] = useState(0);
  const clean = code.replace(/\s+/g, "");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || done) return;
    setPending(true);
    setError(null);
    const { error } = backup
      ? await authClient.twoFactor.verifyBackupCode({ code: clean })
      : await authClient.twoFactor.verifyTotp({ code: clean });
    setPending(false);
    if (error) {
      setShake((s) => s + 1);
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
    setDone(true);
    queueSplash();
    // A full load into the app: no state from the signed-out pages carries over, and a client-side refresh here
    // would re-request the auth pages' segments at the new URL (404s in production).
    setTimeout(() => window.location.replace(safeNext(next)), reduce ? 0 : 550);
  }

  const lit = backup
    ? Math.round(SHIELD * Math.min(1, clean.length / 10))
    : Math.round((PHONE * Math.min(6, clean.length)) / 6);
  const art = (small?: boolean) =>
    done ? (
      <PixelArt name="g" small={small} isOn={() => true} />
    ) : (
      <PixelArt
        name={backup ? "shield" : "phone"}
        small={small}
        busy={pending}
        shake={shake}
        isOn={({ i }) => i < lit}
      />
    );
  const caption = done
    ? "Welcome back."
    : error
      ? "Not that one. Try the newest code."
      : backup
        ? "Each backup code works once."
        : "Open your authenticator app. The code changes every 30 seconds.";

  return (
    <AuthShell
      corner={
        <Link href="/sign-in" className="font-medium text-foreground underline underline-offset-4">
          Back to sign in
        </Link>
      }
      art={art()}
      smallArt={art(true)}
      caption={caption}
      captionKey={caption}
    >
      <form key={backup ? "backup" : "app"} onSubmit={onSubmit} className="grid gap-5">
        <AuthHeading>{done ? "You're in." : "One more step."}</AuthHeading>
        <p className={AUTH_LEAD}>
          {backup ? "Enter one of the backup codes you saved." : "Enter the 6-digit code from your authenticator app."}
        </p>
        <AuthField id="code" label={backup ? "Backup code" : "6-digit code"}>
          <Input
            id="code"
            name="code"
            autoComplete="one-time-code"
            placeholder={backup ? "abcde-fghij" : "123 456"}
            inputMode={backup ? "text" : "numeric"}
            pattern={backup ? undefined : "[0-9 ]{6,7}"}
            maxLength={backup ? 32 : 7}
            autoFocus
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className={cn(AUTH_INPUT, "font-mono tracking-[0.3em] md:text-xl")}
          />
        </AuthField>
        {error && <AuthError>{error}</AuthError>}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Button type="submit" disabled={pending || done} className={AUTH_BUTTON}>
            {pending ? "Checking…" : done ? "Opening Gawi…" : "Continue"}
          </Button>
          <button
            type="button"
            className="text-muted-foreground text-sm underline-offset-4 hover:text-foreground hover:underline"
            onClick={() => {
              setBackup((b) => !b);
              setCode("");
              setError(null);
            }}
          >
            {backup ? "Use the authenticator app instead" : "Use a backup code"}
          </button>
        </div>
        <AuthAssure>Five wrong codes and you'll start again from your password.</AuthAssure>
      </form>
    </AuthShell>
  );
}
