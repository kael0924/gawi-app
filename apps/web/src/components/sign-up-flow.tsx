"use client";
// Sign-up, one step at a time (design canvas "Sign-up", approved 2026-12-26): email, password, the 6-digit code
// from the welcome email, then "You're in". The square picture on the right answers every keystroke: the envelope
// fills as the email is typed, the padlock fills with password strength, the open envelope fills digit by digit,
// and a "g" lights up at the end.
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { safeNext } from "@/components/auth-form";
import { GawiIcon } from "@/components/brand/gawi-icon";
import { GawiLockup } from "@/components/brand/gawi-mark";
import { CodeInput } from "@/components/common/code-input";
import { PasswordInput } from "@/components/common/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const PASSWORD_MIN = 10;
const GREENS = ["#26a641", "#39d353", "#0e4429", "#4ae168"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// 11 by 9 pictures in habit squares. X = part of the picture, o = outline that lights only at full strength.
const ART = {
  mail: [
    "...........",
    ".XXXXXXXXX.",
    ".XX.....XX.",
    ".X.X...X.X.",
    ".X..X.X..X.",
    ".X...X...X.",
    ".X.......X.",
    ".XXXXXXXXX.",
    "...........",
  ],
  lock: [
    "...........",
    "....ooo....",
    "...o...o...",
    "...o...o...",
    "..XXXXXXX..",
    "..XXXXXXX..",
    "..XXX.XXX..",
    "..XXXXXXX..",
    "...........",
  ],
  open: [
    "...........",
    ".XXXXXXXXX.",
    ".X.X...X.X.",
    ".X..XXX..X.",
    ".X.......X.",
    ".X..XXX..X.",
    ".X.......X.",
    ".XXXXXXXXX.",
    "...........",
  ],
  g: [
    "....XXXX...",
    "...X....X..",
    "...X....X..",
    "...X....X..",
    "....XXXXX..",
    ".........X.",
    "...XXXXX...",
    "...........",
    "...........",
  ],
};

type Step = 0 | 1 | 2 | 3;

export function strength(pw: string) {
  return (
    (pw.length >= PASSWORD_MIN ? 1 : 0) +
    (pw.length >= 14 ? 1 : 0) +
    (/\d/.test(pw) && /[a-z]/i.test(pw) ? 1 : 0) +
    (/[^a-z0-9]/i.test(pw) || pw.length >= 20 ? 1 : 0)
  );
}

/** A starting name from the email; onboarding asks for the real one right after. */
function nameFromEmail(email: string) {
  const local =
    email
      .split("@")[0]
      ?.replace(/[._+-]+/g, " ")
      .trim() ?? "";
  const name = local.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 60);
  return name || "Friend";
}

function SquareArt({
  step,
  email,
  score,
  code,
  small,
}: {
  step: Step;
  email: string;
  score: number;
  code: string;
  small?: boolean;
}) {
  const rows = step === 0 ? ART.mail : step === 1 ? ART.lock : step === 2 ? ART.open : ART.g;
  const total = rows.join("").split("X").length - 1;
  const lit =
    step === 0
      ? Math.round(total * Math.min(1, email.length / 14))
      : step === 2
        ? Math.round((total * code.length) / 6)
        : total;
  let n = 0;
  return (
    <div
      aria-hidden="true"
      className={cn("grid grid-cols-[repeat(11,var(--c))]", small ? "gap-1 [--c:14px]" : "gap-[7px] [--c:26px]")}
    >
      {rows.flatMap((row, r) =>
        [...row].map((ch, c) => {
          const key = `${step}-${r}-${c}`;
          let color: string | undefined;
          let on = false;
          if (ch === "X") {
            const i = n++;
            on = step === 1 ? r >= 8 - score : i < lit;
            if (on) color = GREENS[(r + c) % 4];
          } else if (ch === "o" && score >= 4) {
            on = true;
            color = GREENS[(r + c) % 4];
          }
          return (
            <motion.span
              key={key}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: on ? 1 : 0.86, opacity: 1 }}
              transition={{ type: "spring", stiffness: 500, damping: 26, delay: (r * 11 + c) * 0.004 }}
              style={color ? { backgroundColor: color } : undefined}
              className={cn(
                "size-[var(--c)] transition-colors duration-300",
                small ? "rounded-[3px]" : "rounded-[7px]",
                !color && (ch === "." ? "bg-muted" : "bg-zinc-300 dark:bg-zinc-700"),
              )}
            />
          );
        }),
      )}
    </div>
  );
}

const CAPTION = [
  "Your email, confirmed with a code. No links to click.",
  "The lock fills as your password gets stronger.",
  "One short code, then you're in.",
  "Your first square. More every day you show up.",
];
const ASSURE = [
  "We use it to sign you in and reach you. We never share it.",
  "Stored as a one-way hash: no one, including us, can read it.",
  "The code proves the inbox is yours, so resets and invites reach you.",
  "Two-step sign-in is one of the next questions.",
];
const STEPS = ["Email", "Password", "Code", "Done"];

export function SignUpFlow() {
  const next = useSearchParams().get("next");
  const [step, setStep] = useState<Step>(0);
  const [dir, setDir] = useState(1);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [wait, setWait] = useState(0);
  const score = strength(password);

  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const go = (s: Step) => {
    setDir(s > step ? 1 : -1);
    setError(null);
    setStep(s);
  };
  // After sign-up: an invite link brought them here, or onboarding comes next.
  const finish = () => window.location.replace(next ? safeNext(next) : "/welcome");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (step === 0) {
      if (!EMAIL.test(email.trim())) return setError("That email doesn't look right yet.");
      return go(1);
    }
    if (step === 1) {
      if (password.length < PASSWORD_MIN) return setError(`${PASSWORD_MIN - password.length} more characters to go.`);
      setPending(true);
      setError(null);
      const { error } = await authClient.signUp.email({
        email: email.trim(),
        password,
        name: nameFromEmail(email.trim()),
      });
      setPending(false);
      if (error) return setError(error.message ?? "That didn't work. Try again.");
      setWait(30);
      return go(2);
    }
    if (step === 3) finish();
  }

  async function onCode(v: string) {
    setCode(v);
    setInvalid(false);
    setError(null);
    if (v.length < 6) return;
    setPending(true);
    const { error } = await authClient.emailOtp.verifyEmail({ email: email.trim(), otp: v });
    setPending(false);
    if (error) {
      setInvalid(true);
      setCode("");
      return setError(error.message ?? "That code didn't match. Try again.");
    }
    go(3);
  }

  async function resend() {
    setWait(30);
    const { error } = await authClient.emailOtp.sendVerificationOtp({
      email: email.trim(),
      type: "email-verification",
    });
    if (error) setError(error.message ?? "Couldn't send a new code. Try again in a minute.");
  }

  const ready = step === 0 ? EMAIL.test(email.trim()) : step === 1 ? password.length >= PASSWORD_MIN : true;
  const heading = ["Start with your email.", "Now a password.", "Check your inbox.", "You're in."][step];

  return (
    <div className="relative grid w-full max-w-[1080px] overflow-hidden rounded-2xl border bg-background/85 shadow-[0_24px_60px_-32px_rgba(0,0,0,.25)] backdrop-blur-[2px] lg:grid-cols-[minmax(0,1fr)_440px]">
      <section className="flex min-h-[580px] flex-col p-7 sm:p-12">
        <header className="flex items-center justify-between gap-4">
          <GawiLockup size={28} />
          <p className="text-muted-foreground text-sm">
            <span className="hidden sm:inline">Have an account? </span>
            <Link href="/sign-in" className="font-medium text-foreground underline underline-offset-4">
              Sign in
            </Link>
          </p>
        </header>

        <div className="mt-8 lg:hidden">
          <SquareArt step={step} email={email} score={score} code={code} small />
        </div>

        <form onSubmit={submit} className="my-auto grid max-w-[520px] gap-5 py-8" noValidate>
          <AnimatePresence mode="wait" initial={false} custom={dir}>
            <motion.div
              key={step}
              custom={dir}
              initial={{ opacity: 0, x: dir * 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: dir * -28 }}
              transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
              className="grid gap-5"
            >
              <h1 className="text-balance font-semibold text-[40px] leading-[1.02] tracking-[-0.045em] sm:text-[56px]">
                {heading}
              </h1>

              {step === 0 && (
                <>
                  <p className="text-lg text-muted-foreground">It's how you sign in and how we reach you.</p>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    aria-label="Email"
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="h-14 rounded-xl px-4 text-lg md:text-lg"
                  />
                </>
              )}

              {step === 1 && (
                <>
                  <p className="text-lg text-muted-foreground">Ten characters or more. A short sentence works well.</p>
                  <PasswordInput
                    id="password"
                    aria-label="Password"
                    autoComplete="new-password"
                    placeholder="At least 10 characters"
                    autoFocus
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-14 rounded-xl [&_input]:px-4 [&_input]:text-lg"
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
                        : password.length < PASSWORD_MIN
                          ? `${PASSWORD_MIN - password.length} more to go`
                          : ["", "Okay", "Good", "Strong", "Very strong"][score]}
                    </span>
                  </div>
                </>
              )}

              {step === 2 && (
                <>
                  <p className="text-lg text-muted-foreground">
                    We sent a 6-digit code to <span className="font-medium text-foreground">{email.trim()}</span>. It
                    works for 10 minutes.
                  </p>
                  <CodeInput value={code} onChange={onCode} disabled={pending} invalid={invalid} autoFocus />
                  <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                    <button
                      type="button"
                      onClick={resend}
                      disabled={wait > 0}
                      className="font-medium underline underline-offset-4 disabled:text-muted-foreground disabled:no-underline"
                    >
                      {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
                    </button>
                    <button
                      type="button"
                      onClick={finish}
                      className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      I'll do this later
                    </button>
                  </div>
                </>
              )}

              {step === 3 && (
                <p className="text-lg text-muted-foreground">
                  Your email is confirmed and your private space is ready. A few quick questions and it will feel like
                  yours.
                </p>
              )}
            </motion.div>
          </AnimatePresence>

          {error && (
            <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-destructive text-sm">
              {error}
            </p>
          )}

          {step !== 2 && (
            <div className="flex gap-2.5">
              {step === 1 && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-12 rounded-xl px-5 text-base"
                  onClick={() => go(0)}
                >
                  Back
                </Button>
              )}
              <Button
                type="submit"
                disabled={pending}
                className={cn("h-12 rounded-xl px-6 text-base transition-opacity", !ready && "opacity-50")}
              >
                {pending ? "One moment…" : ["Continue", "Create my account", "", "Set up my space"][step]}
              </Button>
            </div>
          )}
          <p className="flex items-center gap-2 text-muted-foreground text-xs">
            <GawiIcon name="lock" className="size-3.5" />
            {ASSURE[step]}
          </p>
        </form>

        <ol className="flex flex-wrap gap-x-5 gap-y-2 text-muted-foreground text-xs" aria-label="Progress">
          {STEPS.map((label, i) => (
            <li
              key={label}
              className={cn("flex items-center gap-2", i === step && "text-foreground")}
              aria-current={i === step ? "step" : undefined}
            >
              <motion.span
                animate={{ scale: i === step ? 1.15 : 1 }}
                style={i <= step ? { backgroundColor: GREENS[i % 4] } : undefined}
                className={cn("size-2.5 rounded-[3px] transition-colors duration-300", i > step && "bg-muted")}
              />
              {label}
            </li>
          ))}
        </ol>
      </section>

      <aside className="hidden flex-col items-center justify-center gap-7 border-l bg-muted/40 p-10 lg:flex">
        <SquareArt step={step} email={email} score={score} code={code} />
        <AnimatePresence mode="wait">
          <motion.p
            key={step === 1 && score >= 4 ? "locked" : step}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="max-w-[340px] text-balance text-center text-muted-foreground"
          >
            {step === 1 && score >= 4 ? "Locked tight." : CAPTION[step]}
          </motion.p>
        </AnimatePresence>
      </aside>
    </div>
  );
}
