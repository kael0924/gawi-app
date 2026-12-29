"use client";
import { PasskeyFailedError, UnsupportedKdfError, WrongPassphraseError, wasmAvailable } from "@gawi/notes-core";
import { CircleAlert, Clock } from "lucide-react";
import { useAnimate, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { usePreferences } from "@/lib/preferences";
import { autoLockedMessage, lockOutcomeLine, relockPhrase } from "./copy";
import { ForgotPassphrase } from "./forgot-dialog";
import { LockedError, useNoteLock } from "./lock-store";
import { PasskeyCancelledError, prfSupported, rememberedCredentialId } from "./passkey";
import { PassphraseInput } from "./passphrase-input";
import { PixelFinger } from "./pixel-finger";
import { PixelLock } from "./pixel-lock";
import { usablePasskeys, useVault } from "./vault-api";
import { clearWrongTries, recordWrongTry, waitEndsAt, wrongTries } from "./wrong-tries";

const waitText = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return s < 60 ? `${s} second${s === 1 ? "" : "s"}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

type View = "ready" | "waiting" | "failed" | "passphrase";

const linkClass =
  "min-h-11 rounded-md px-2 text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50";

/**
 * Shown in place of a locked note's text while locked notes are locked (design: locked-notes.html, unlockCard()).
 * One passphrase opens every locked note. A wrong passphrase keeps what was typed so a typo can be fixed; every
 * third wrong try adds a wait (30 s, 1 min, then 5 min), kept in memory only. After an automatic lock it says why
 * and whether the last changes were saved first (or kept as a new note, or not saved).
 *
 * With a fingerprint added on this device it leads with "Unlock with fingerprint" and keeps the passphrase one tap
 * away. A cancelled or failed fingerprint never counts as a wrong try. Without one, the card is the passphrase card.
 *
 * `kind="diary"`: the same card in front of Diary ("Lock Diary too"), titled "Diary is locked" with Diary's copy.
 */
export function UnlockCard({
  noteTitle,
  tags,
  kind = "note",
}: {
  noteTitle?: string;
  tags?: string[];
  kind?: "note" | "diary";
}) {
  const lock = useNoteLock();
  const vault = useVault();
  const mode = usePreferences().notesAutoLock;
  const reduce = useReducedMotion();
  const input = useRef<HTMLInputElement>(null);

  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [error, setError] = useState("");
  const [unsupported, setUnsupported] = useState(false);
  const [card, animate] = useAnimate<HTMLDivElement>();
  // Both start at 0 and are read from the clock after mount: Next refuses Date.now() during render.
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(0);
  const [forgot, setForgot] = useState(false);
  // Fingerprint: undefined until prfSupported() answers, so the button never flashes in and out.
  const [prf, setPrf] = useState<boolean>();
  const [view, setView] = useState<View>("passphrase");
  const backTo = useRef<View>("passphrase");
  // Bumped by Cancel and by each new try; an answer from an older try is ignored.
  const run = useRef(0);
  const decided = useRef(false);
  // Mirrors the module-level count so the "one more try" hint re-renders (the React Compiler caches pure reads).
  const [tries, setTries] = useState(() => wrongTries());

  // Defensive: the cached vault always has a passkey list (vault-api fills it in after create and patch).
  const passkeys = vault.data?.passkeys ? usablePasskeys(vault.data) : [];
  const fingerprint = prf === true && passkeys.length > 0;

  useEffect(() => {
    let alive = true;
    void prfSupported().then((ok) => alive && setPrf(ok));
    return () => {
      alive = false;
    };
  }, []);

  // Start on the big button when this device's remembered fingerprint is still on the account; otherwise the passphrase.
  useEffect(() => {
    if (decided.current || prf !== true || !vault.data?.passkeys) return;
    const rows = usablePasskeys(vault.data);
    if (rows.length === 0) return;
    decided.current = true;
    const remembered = rememberedCredentialId();
    if (remembered && rows.some((r) => r.credentialId === remembered)) setView("ready");
  }, [prf, vault.data]);

  // A wait from an earlier unlock card (another locked note) still applies here.
  useEffect(() => {
    const ends = waitEndsAt();
    if (!ends) return;
    setNow(Date.now());
    setUntil(ends);
  }, []);

  // Count down the wait once a second, then let the person try again.
  useEffect(() => {
    if (!until) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= until) {
        setUntil(0);
        window.setTimeout(() => input.current?.focus(), 0);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [until]);

  const waiting = until > now;
  const cantOpen = unsupported || (vault.data?.kdf === "argon2id" && !wasmAvailable());

  async function submit() {
    if (busy || waiting || !value) return;
    // A wait started elsewhere (lock sheet, Settings, another card) since this card mounted applies here too.
    const ends = waitEndsAt();
    if (ends) {
      setNow(Date.now());
      setUntil(ends);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await lock.unlock(value);
      clearWrongTries();
      setTries(0);
      setValue("");
      setWrong(false);
    } catch (e) {
      if (e instanceof WrongPassphraseError) {
        const ends = recordWrongTry();
        setTries(wrongTries());
        setWrong(true);
        if (!reduce && card.current) void animate(card.current, { x: [0, -6, 5, -3, 0] }, { duration: 0.32 });
        setNow(Date.now());
        setUntil(ends);
        if (!ends)
          window.setTimeout(() => {
            input.current?.focus();
            input.current?.select();
          }, 0);
      } else if (e instanceof UnsupportedKdfError) {
        setUnsupported(true);
      } else if (!(e instanceof LockedError)) {
        // Locked again (here or in another tab) while unlocking: just try again. Anything else is shown.
        setError(e instanceof Error ? e.message : "Couldn't open your notes. Try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function touch() {
    if (busy) return;
    const id = ++run.current;
    backTo.current = view === "waiting" ? backTo.current : view;
    setError("");
    setView("waiting");
    try {
      await lock.unlockWithPasskey();
      // Opened by fingerprint: earlier wrong passphrase tries no longer count toward a wait.
      clearWrongTries();
      setTries(0);
    } catch (e) {
      if (run.current !== id) return;
      if (e instanceof PasskeyFailedError) setView("failed");
      else {
        setView(backTo.current);
        if (!(e instanceof PasskeyCancelledError || e instanceof LockedError))
          setError(e instanceof Error ? e.message : "Couldn't open your notes. Try again.");
      }
    }
  }

  // The browser's prompt can't be aborted from here, so Cancel puts the card back and ignores what the prompt says.
  function cancelTouch() {
    run.current++;
    setView(backTo.current);
  }

  const shown: View = fingerprint ? view : "passphrase";
  const touching = shown === "waiting";
  const device = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches ? "phone" : "Mac";
  const autoLocked = !lock.unlocked && (lock.lastReason === "idle" || lock.lastReason === "blur");
  // Locked from another tab or by signing out: only worth a line when something wasn't saved onto the note.
  const missed =
    !lock.unlocked && !autoLocked && lock.lastOutcome !== null && lock.lastOutcome !== "saved"
      ? lock.lastOutcome
      : null;
  const nearWait = tries % 3 === 2;

  return (
    <div className="grid min-h-0 flex-1 place-items-center px-5 py-7">
      <div ref={card} className="grid w-full max-w-[380px] justify-items-center gap-3 text-center">
        <PixelLock size="lg" open={lock.unlocked} />
        <h2 className="mt-1.5 font-semibold text-[17px] tracking-tight">
          {kind === "diary" ? "Diary is locked" : noteTitle || "Untitled"}
        </h2>
        {tags && tags.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1.5">
            {tags.map((t) => (
              <span key={t} className="rounded-md bg-muted px-1.5 py-0.5 text-muted-foreground text-xs">
                {t}
              </span>
            ))}
          </div>
        )}

        {autoLocked && (
          <div className="flex w-full items-start gap-1.5 rounded-lg bg-muted px-2.5 py-2 text-left text-[13px] text-muted-foreground">
            <Clock className="mt-px size-4 shrink-0" aria-hidden />
            <span>{autoLockedMessage(mode, lock.lastReason as "idle" | "blur", lock.lastOutcome ?? "saved")}</span>
          </div>
        )}
        {missed && (
          <div className="flex w-full items-start gap-1.5 rounded-lg bg-muted px-2.5 py-2 text-left text-[13px] text-muted-foreground">
            <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
            <span>{lockOutcomeLine(missed)}</span>
          </div>
        )}

        {shown === "waiting" ? (
          <>
            <div role="status" className="flex items-center gap-2.5 py-2 text-[13.5px] text-muted-foreground">
              <PixelFinger size="md" pulse className="text-ok" />
              <span>Touch the sensor on your {device}…</span>
            </div>
            <button type="button" onClick={cancelTouch} className={linkClass}>
              Cancel
            </button>
          </>
        ) : shown === "ready" || shown === "failed" ? (
          <>
            <p className="text-[13.5px] text-muted-foreground">
              {kind === "diary"
                ? "Use your fingerprint or passphrase to open Diary. It also opens your locked notes."
                : "This note is locked. Use your fingerprint or passphrase to open it and your other locked notes."}
            </p>
            {shown === "failed" && (
              <p role="alert" className="flex items-start gap-1.5 text-[13px] text-destructive-text">
                <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
                <span>Fingerprint didn't work. Try again, or use your passphrase.</span>
              </p>
            )}
            {error && (
              <p role="alert" className="flex items-start gap-1.5 text-[13px] text-destructive-text">
                <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
                <span>{error}</span>
              </p>
            )}
            <Button type="button" className="h-11 w-full gap-2.5" onClick={() => void touch()}>
              <PixelFinger size="md" />
              {shown === "failed" ? "Try fingerprint again" : "Unlock with fingerprint"}
            </Button>
            <button
              type="button"
              onClick={() => {
                setError("");
                setView("passphrase");
              }}
              className={linkClass}
            >
              Use passphrase instead
            </button>
          </>
        ) : cantOpen ? (
          <div className="grid gap-1.5" role="status">
            <p className="font-medium text-sm">This browser can't open locked notes</p>
            <p className="text-[13.5px] text-muted-foreground">
              Locked notes need WebAssembly, which is turned off or missing here. Open Gawi in another browser, or turn
              WebAssembly back on in this one.
            </p>
          </div>
        ) : (
          <>
            <p className="text-[13.5px] text-muted-foreground">
              {kind === "diary"
                ? "Enter your passphrase to open Diary and your locked notes."
                : "This note is locked. Enter your passphrase to open it and your other locked notes."}
            </p>
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
              className="grid w-full gap-2 text-left"
            >
              <Label htmlFor="ln-unlock" className="sr-only">
                Passphrase
              </Label>
              <PassphraseInput
                ref={input}
                id="ln-unlock"
                autoComplete="current-password"
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  setError("");
                }}
                disabled={waiting}
                aria-invalid={wrong && !waiting}
                aria-describedby="ln-unlock-msg"
                placeholder="Passphrase"
              />
              <div id="ln-unlock-msg" aria-live="polite" className="text-[13px]">
                {waiting ? (
                  <p className="flex items-start gap-1.5 text-warn">
                    <Clock className="mt-px size-4 shrink-0" aria-hidden />
                    <span>
                      Too many tries. Try again in <b className="tabular-nums">{waitText(until - now)}</b>.
                    </span>
                  </p>
                ) : wrong ? (
                  <p className="flex items-start gap-1.5 text-destructive-text">
                    <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
                    <span>
                      That passphrase didn't open your notes. Check for typos, spaces and caps lock.
                      {nearWait ? " One more wrong try adds a short wait." : ""}
                    </span>
                  </p>
                ) : error ? (
                  <p className="flex items-start gap-1.5 text-destructive-text">
                    <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
                    <span>{error}</span>
                  </p>
                ) : null}
              </div>
              <Button type="submit" className="h-11 w-full" disabled={waiting || busy || !value}>
                {busy ? "Unlocking…" : "Unlock"}
              </Button>
            </form>
          </>
        )}

        {fingerprint && shown === "passphrase" && (
          <button
            type="button"
            onClick={() => void touch()}
            className={`${linkClass} inline-flex items-center gap-1.5`}
          >
            <PixelFinger />
            Use fingerprint instead
          </button>
        )}
        <button type="button" onClick={() => setForgot(true)} disabled={touching} className={linkClass}>
          Forgot passphrase?
        </button>
        <span className="text-muted-foreground/80 text-xs">Locks again {relockPhrase(mode)}.</span>
      </div>
      <ForgotPassphrase open={forgot} onOpenChange={setForgot} />
    </div>
  );
}
