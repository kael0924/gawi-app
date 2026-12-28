"use client";
import { createVault, passphraseLongEnough, suggestPassphrase, type VaultBlob } from "@gawi/notes-core";
import { Eye, KeyRound, Lock, Shuffle } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePreferences } from "@/lib/preferences";
import { relockPhrase } from "./copy";
import { useNoteLock } from "./lock-store";
import { btn, Point, RecoveryActions, RecoveryWords, Steps, Warn } from "./parts";
import { FieldMessage, PassphraseInput } from "./passphrase-input";
import { PassphraseMeter } from "./passphrase-meter";
import { PixelLock } from "./pixel-lock";
import { useCreateVault } from "./vault-api";

type Step = 1 | 2 | 3 | 4 | 5;
/** Words asked back on the check step (1-based). */
const CHECK = [3, 7, 11] as const;

/**
 * First-time set-up of locked notes: what locking means → choose a passphrase → save the recovery phrase → type
 * words 3, 7 and 11 back → ready. The vault is made in the browser when the passphrase step is done, but only sent
 * to Gawi at Finish (or Skip), so leaving half way leaves nothing behind. After it is saved, the notes are unlocked
 * with the new passphrase and `onDone` is called once, while the Ready step shows. `onOpenChange(false)` follows
 * when the person closes the Ready step (Done, Esc or the close button). `noteTitle`, once given, adds
 * '"<title>" is locked.' to the Ready step (set-up started from Lock this note).
 */
export function LockedNotesSetup({
  open,
  onOpenChange,
  onDone,
  noteTitle,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
  noteTitle?: string;
}) {
  const { unlock } = useNoteLock();
  const save = useCreateVault();
  const mode = usePreferences().notesAutoLock;

  // All state lives here, not in the steps: the dialog body remounts when it switches between Dialog and Drawer.
  const [step, setStep] = useState<Step>(1);
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [suggested, setSuggested] = useState("");
  const [made, setMade] = useState<{ pass: string; vault: VaultBlob; phrase: string } | null>(null);
  const [savedChk, setSavedChk] = useState(false);
  const [words, setWords] = useState<Record<number, string>>({});
  const [skip, setSkip] = useState<0 | 1 | 2>(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Once the vault is on the server it is never posted again (double click, or unlock failing afterwards).
  const posted = useRef(false);
  // The same fact for rendering: once the vault is saved, only "Try again" (open the notes) is offered, so Back,
  // Skip or the word check can't make a different vault from the one Gawi holds.
  const [saved, setSaved] = useState(false);
  const doneCalled = useRef(false);

  // Wipe everything, including the passphrase and phrase, whenever the dialog closes.
  useEffect(() => {
    if (open) return;
    setStep(1);
    setP1("");
    setP2("");
    setSuggested("");
    setMade(null);
    setSavedChk(false);
    setWords({});
    setSkip(0);
    setBusy(false);
    setError("");
    posted.current = false;
    setSaved(false);
    doneCalled.current = false;
  }, [open]);

  const go = (s: Step) => {
    setError("");
    setStep(s);
  };

  const passOk = passphraseLongEnough(p1) && p1 === p2;

  async function toPhrase() {
    if (!passOk || busy) return;
    if (made?.pass === p1) return go(3);
    setBusy(true);
    setError("");
    try {
      const { vault, recoveryPhrase } = await createVault(p1);
      if (!recoveryPhrase) throw new Error("Couldn't make a recovery phrase in this browser. Try again.");
      // A new passphrase means a new phrase: whatever was ticked or typed for the old one no longer counts.
      setMade({ pass: p1, vault, phrase: recoveryPhrase });
      setSavedChk(false);
      setWords({});
      setSkip(0);
      setStep(3);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't set up locked notes in this browser.");
    } finally {
      setBusy(false);
    }
  }

  /** Saves the vault (with or without the recovery wrap), unlocks with the passphrase, then shows Ready. */
  async function finish(withRecovery: boolean) {
    if (!made || busy) return;
    setBusy(true);
    setError("");
    try {
      if (!posted.current) {
        const vault: VaultBlob = withRecovery
          ? made.vault
          : { ...made.vault, recoverySalt: null, wrappedByRecovery: null };
        await save.mutateAsync(vault);
        posted.current = true;
      }
      await unlock(made.pass);
      setMade((m) => (m ? { ...m, phrase: "" } : m)); // the phrase isn't needed any more
      setStep(5);
      if (!doneCalled.current) {
        doneCalled.current = true;
        onDone?.();
      }
    } catch (e) {
      // Saved but not opened: from now on only "Try again" (open the notes) is offered.
      if (posted.current) setSaved(true);
      setError(
        posted.current
          ? "Locked notes are set up, but they didn't open. Try again."
          : e instanceof Error
            ? e.message
            : "Couldn't save. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  function checkWords() {
    if (!made) return;
    const list = made.phrase.split(" ");
    const ok = CHECK.every((k) => (words[k] ?? "").trim().toLowerCase() === list[k - 1]);
    if (!ok) return setError("One or more words don't match. Look at your saved phrase again.");
    void finish(true);
  }

  const view: { title: string; description?: string; body: ReactNode; footer: ReactNode } = (() => {
    if (saved && step < 5)
      return {
        title: "Locked notes are set up",
        description: "Your passphrase is saved, but your notes didn't open on this device yet.",
        body: (
          <div className="grid gap-2">
            <p className="text-muted-foreground text-sm">Try opening them again. Nothing needs to be set up twice.</p>
            <FieldMessage>{error}</FieldMessage>
          </div>
        ),
        footer: (
          <Button className={btn} onClick={() => void finish(true)} disabled={busy}>
            {busy ? "Opening…" : "Try again"}
          </Button>
        ),
      };
    switch (step) {
      case 1:
        return {
          title: "Lock notes with a passphrase",
          body: (
            <>
              <Steps at={1} />
              <div className="grid gap-2.5 text-sm">
                <Point icon={<Lock />}>
                  <b>The text is scrambled on your device</b> before it is saved. Gawi only ever stores unreadable text.
                </Point>
                <Point icon={<Eye />}>
                  <b>The title and tags stay readable</b>, so you can still find the note in the list and in search.
                  Keep secrets out of titles.
                </Point>
                <Point icon={<KeyRound />}>
                  <b>One passphrase opens all locked notes.</b> They lock again {relockPhrase(mode)}.
                </Point>
              </div>
              <Warn>
                <span>
                  <b className="font-medium">Gawi can't reset this passphrase.</b> If you forget it and lose your
                  recovery phrase, your locked notes can't be opened by anyone.
                </span>
              </Warn>
            </>
          ),
          footer: (
            <>
              <Button variant="outline" className={btn} onClick={() => onOpenChange(false)}>
                Not now
              </Button>
              <Button className={btn} onClick={() => go(2)}>
                Choose a passphrase
              </Button>
            </>
          ),
        };
      case 2:
        return {
          title: "Choose a passphrase",
          description:
            "Use something you will remember but nobody could guess. It is separate from your account password.",
          body: (
            <form
              id="ln-setup-pass"
              onSubmit={(e) => {
                e.preventDefault();
                void toPhrase();
              }}
              className="grid gap-3"
            >
              <Steps at={2} />
              <div className="grid gap-1.5">
                <Label htmlFor="ln-p1">Passphrase</Label>
                <PassphraseInput
                  id="ln-p1"
                  autoComplete="new-password"
                  value={p1}
                  onChange={(e) => setP1(e.target.value)}
                  aria-describedby="ln-p1-meter"
                  autoFocus
                />
                <PassphraseMeter value={p1} id="ln-p1-meter" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ln-p2">Type it again</Label>
                <PassphraseInput
                  id="ln-p2"
                  autoComplete="new-password"
                  value={p2}
                  onChange={(e) => setP2(e.target.value)}
                  aria-invalid={!!p2 && p2 !== p1}
                  aria-describedby="ln-p2-msg"
                />
                <FieldMessage id="ln-p2-msg">{p2 && p2 !== p1 ? "These don't match yet." : ""}</FieldMessage>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Button
                  type="button"
                  variant="outline"
                  className={btn}
                  onClick={() => {
                    const s = suggestPassphrase();
                    setSuggested(s);
                    setP1(s);
                    setP2(s);
                  }}
                >
                  <Shuffle /> Suggest one
                </Button>
                {suggested && (
                  <span className="text-[13px] text-muted-foreground" aria-live="polite">
                    Suggested: <b className="font-mono font-medium text-foreground">{suggested}</b>
                  </span>
                )}
              </div>
              <FieldMessage>{error}</FieldMessage>
            </form>
          ),
          footer: (
            <>
              <Button variant="outline" className={btn} onClick={() => go(1)} disabled={busy}>
                Back
              </Button>
              <Button type="submit" form="ln-setup-pass" className={btn} disabled={!passOk || busy}>
                {busy ? "Setting up…" : "Continue"}
              </Button>
            </>
          ),
        };
      case 3:
        return {
          title: "Save your recovery phrase",
          description:
            "If you forget your passphrase, these 12 words are the only other way into your locked notes. This is the only time Gawi shows them.",
          body: made && (
            <>
              <Steps at={3} />
              <RecoveryWords phrase={made.phrase} />
              <RecoveryActions phrase={made.phrase} />
              <Label className="mt-4 flex items-start gap-2.5 font-normal text-sm leading-snug">
                <Checkbox
                  checked={savedChk}
                  onCheckedChange={(c) => setSavedChk(c === true)}
                  className="mt-0.5 size-5"
                />
                I wrote these words down or saved the kit somewhere safe, not in Gawi.
              </Label>
              {skip === 0 && (
                <button
                  type="button"
                  onClick={() => setSkip(1)}
                  className="mt-3 min-h-11 text-left text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  Continue without a recovery phrase
                </button>
              )}
              {skip === 1 && (
                <Warn>
                  <span>
                    <b className="font-medium">Without a recovery phrase, a forgotten passphrase can't be fixed.</b>{" "}
                    Your locked notes would be gone for good. Saving the 12 words takes a minute.
                  </span>
                  <span className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" className="h-11 sm:h-10" onClick={() => setSkip(0)}>
                      Keep the recovery phrase
                    </Button>
                    <Button size="sm" variant="ghost" className="h-11 sm:h-10" onClick={() => setSkip(2)}>
                      Skip anyway
                    </Button>
                  </span>
                </Warn>
              )}
              {skip === 2 && (
                <Warn tone="danger">
                  <span>
                    <b className="font-medium">Last check.</b> Nobody, including Gawi, can open your locked notes if you
                    forget the passphrase. You can make a recovery phrase later in Settings.
                  </span>
                  <span className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-11 sm:h-10"
                      onClick={() => setSkip(0)}
                      disabled={busy}
                    >
                      Keep the recovery phrase
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="h-11 sm:h-10"
                      onClick={() => void finish(false)}
                      disabled={busy}
                    >
                      {busy ? "Saving…" : "Skip, I accept the risk"}
                    </Button>
                  </span>
                </Warn>
              )}
              <FieldMessage>{error}</FieldMessage>
            </>
          ),
          footer: (
            <>
              <Button variant="outline" className={btn} onClick={() => go(2)} disabled={busy}>
                Back
              </Button>
              <Button className={btn} onClick={() => go(4)} disabled={!savedChk || busy}>
                Continue
              </Button>
            </>
          ),
        };
      case 4:
        return {
          title: "Check your recovery phrase",
          description: "Type three of the words to make sure you have them.",
          body: (
            <form
              id="ln-setup-check"
              onSubmit={(e) => {
                e.preventDefault();
                checkWords();
              }}
            >
              <Steps at={4} />
              <div className="grid gap-2 sm:grid-cols-3">
                {CHECK.map((k, i) => (
                  <div key={k} className="grid gap-1.5">
                    <Label htmlFor={`ln-w${k}`} className="text-[13px]">
                      Word {k}
                    </Label>
                    <Input
                      id={`ln-w${k}`}
                      value={words[k] ?? ""}
                      onChange={(e) => setWords((w) => ({ ...w, [k]: e.target.value }))}
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoFocus={i === 0}
                      aria-invalid={!!error}
                      className="h-11 font-mono text-base md:text-base"
                    />
                  </div>
                ))}
              </div>
              <div className="mt-2">
                <FieldMessage>{error}</FieldMessage>
              </div>
            </form>
          ),
          footer: (
            <>
              <Button variant="outline" className={btn} onClick={() => go(3)} disabled={busy}>
                Back
              </Button>
              <Button type="submit" form="ln-setup-check" className={btn} disabled={busy}>
                {busy ? "Saving…" : "Finish set-up"}
              </Button>
            </>
          ),
        };
      case 5:
        return {
          title: "Locked notes are ready",
          body: (
            <div className="grid justify-items-center gap-3 py-2 text-center">
              <PixelLock size="lg" open />
              <p className="max-w-[40ch] text-muted-foreground text-sm">
                {noteTitle !== undefined && (
                  <b className="font-medium text-foreground">"{noteTitle || "Untitled"}" is locked. </b>
                )}
                Your notes stay open for now and lock again {relockPhrase(mode)}.
              </p>
            </div>
          ),
          footer: (
            <Button className={btn} onClick={() => onOpenChange(false)}>
              Done
            </Button>
          ),
        };
    }
  })();

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(o) => {
        if (!o && busy) return; // don't drop a save half way
        onOpenChange(o);
      }}
      title={view.title}
      description={view.description}
      footer={view.footer}
      // Steps 2–4 hold a passphrase or an unsaved phrase: closing asks first.
      dirty={!saved && step > 1 && step < 5 && (p1 !== "" || made !== null)}
      discardLabel="Stop setting up locked notes?"
    >
      {view.body}
    </ResponsiveDialog>
  );
}
