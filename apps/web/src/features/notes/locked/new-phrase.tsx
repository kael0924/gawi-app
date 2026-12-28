"use client";
import { makeNewRecoveryPhrase, UnsupportedKdfError, WrongPassphraseError } from "@gawi/notes-core";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { btn, RecoveryActions, RecoveryWords } from "./parts";
import { FieldMessage, PassphraseInput } from "./passphrase-input";
import { fetchVault, toVaultBlob, usePatchVault, VAULT_KEY } from "./vault-api";
import { clearWrongTries, recordWrongTry, waitEndsAt } from "./wrong-tries";

type Made = { phrase: string; recoverySalt: string; wrappedByRecovery: string; basedOn: string };

const secs = (until: number) => Math.max(1, Math.ceil((until - Date.now()) / 1000));

/**
 * A new (or first) recovery phrase: confirm with the passphrase → the 12 words, made in the browser → Done. Nothing
 * is sent until Done, so closing early leaves the old phrase working and no unseen phrase behind. The words are
 * never regenerated after they were shown: if the vault changed meanwhile, Done fails and asks to start again.
 * `passphrase`, when the caller already has it (right after a recovery), skips the confirm step. Returned as parts so
 * it can be its own dialog (Settings) or the last step of Forgot passphrase.
 */
export function useNewPhraseForm({
  active,
  hadRecovery,
  passphrase,
  onDone,
}: {
  active: boolean;
  hadRecovery: boolean;
  passphrase?: string;
  onDone: () => void;
}): {
  title: string;
  description: string;
  body: ReactNode;
  footer: (cancel: ReactNode) => ReactNode;
  dirty: boolean;
  busy: boolean;
} {
  const qc = useQueryClient();
  const patch = usePatchVault();
  const [pass, setPass] = useState("");
  const [made, setMade] = useState<Made | null>(null);
  const [savedChk, setSavedChk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const started = useRef(false);

  // Wipe the passphrase and the words whenever it closes.
  useEffect(() => {
    if (active) return;
    setPass("");
    setMade(null);
    setSavedChk(false);
    setBusy(false);
    setError("");
    started.current = false;
  }, [active]);

  async function make(p: string) {
    if (busy || !p) return;
    const wait = waitEndsAt();
    if (wait) return setError(`Too many tries. Try again in ${secs(wait)} seconds.`);
    setBusy(true);
    setError("");
    try {
      const v = await qc.fetchQuery({ queryKey: VAULT_KEY, queryFn: fetchVault, staleTime: 0 });
      if (!v) throw new Error("Locked notes aren't set up any more.");
      const next = await makeNewRecoveryPhrase(toVaultBlob(v), p);
      clearWrongTries();
      setPass("");
      setMade({
        phrase: next.recoveryPhrase,
        recoverySalt: next.vault.recoverySalt ?? "",
        wrappedByRecovery: next.vault.wrappedByRecovery ?? "",
        basedOn: v.updatedAt,
      });
    } catch (e) {
      if (e instanceof WrongPassphraseError) {
        const ends = recordWrongTry();
        setError(
          ends
            ? `Too many tries. Try again in ${secs(ends)} seconds.`
            : "That passphrase didn't open your notes. Check for typos, spaces and caps lock.",
        );
      } else
        setError(
          e instanceof UnsupportedKdfError
            ? "This browser can't open locked notes. Try another browser."
            : e instanceof Error
              ? e.message
              : "Couldn't make a phrase. Try again.",
        );
    } finally {
      setBusy(false);
    }
  }

  // Right after a recovery the passphrase is known: make the words straight away.
  useEffect(() => {
    if (!active || !passphrase || started.current) return;
    started.current = true;
    void make(passphrase);
  });

  async function save() {
    if (!made || !savedChk || busy) return;
    setBusy(true);
    setError("");
    try {
      await patch.mutateAsync({
        recoverySalt: made.recoverySalt,
        wrappedByRecovery: made.wrappedByRecovery,
        expectedUpdatedAt: made.basedOn,
      });
      toast(
        hadRecovery
          ? "New recovery phrase saved. The old one no longer works."
          : "Recovery phrase saved. Keep it somewhere safe, not in Gawi.",
      );
      onDone();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 409
          ? "Locked notes changed on another device, so these words weren't saved. Close this and start again."
          : e instanceof Error
            ? e.message
            : "Couldn't save. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!made) {
    const confirmBody = passphrase ? (
      <div className="grid gap-2">
        <p className="text-muted-foreground text-sm">{busy ? "Making your new words…" : ""}</p>
        <FieldMessage>{error}</FieldMessage>
      </div>
    ) : (
      <form
        id="ln-newphrase"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void make(pass);
        }}
        className="grid gap-1.5"
      >
        <Label htmlFor="ln-newphrase-pass">Your passphrase</Label>
        <PassphraseInput
          id="ln-newphrase-pass"
          autoComplete="current-password"
          value={pass}
          onChange={(e) => {
            setPass(e.target.value);
            setError("");
          }}
          aria-invalid={!!error}
          aria-describedby="ln-newphrase-msg"
          autoFocus
        />
        <FieldMessage id="ln-newphrase-msg">{error}</FieldMessage>
      </form>
    );
    return {
      title: hadRecovery ? "Make a new recovery phrase?" : "Make a recovery phrase",
      description: hadRecovery
        ? "Your current 12 words will stop working. Do this if you lost them or think someone saw them."
        : "12 words that open your locked notes if you forget the passphrase. Gawi shows them only once.",
      body: confirmBody,
      footer: (cancel) => (
        <>
          {cancel}
          {!passphrase && (
            <Button type="submit" form="ln-newphrase" className={btn} disabled={busy || !pass}>
              {busy ? "Making…" : hadRecovery ? "Make a new phrase" : "Make a phrase"}
            </Button>
          )}
        </>
      ),
      dirty: false,
      busy,
    };
  }

  return {
    title: hadRecovery ? "Your new recovery phrase" : "Your recovery phrase",
    description: hadRecovery
      ? "Save these 12 words now. When you press Done, the old phrase stops working."
      : "Save these 12 words now. They start working when you press Done.",
    body: (
      <>
        <RecoveryWords phrase={made.phrase} />
        <RecoveryActions phrase={made.phrase} />
        <Label className="mt-4 flex items-start gap-2.5 font-normal text-sm leading-snug">
          <Checkbox checked={savedChk} onCheckedChange={(c) => setSavedChk(c === true)} className="mt-0.5 size-5" />I
          saved the new words somewhere safe, not in Gawi.
        </Label>
        <div className="mt-2">
          <FieldMessage>{error}</FieldMessage>
        </div>
      </>
    ),
    footer: (cancel) => (
      <>
        {cancel}
        <Button className={btn} onClick={() => void save()} disabled={!savedChk || busy}>
          {busy ? "Saving…" : "Done"}
        </Button>
      </>
    ),
    dirty: true,
    busy,
  };
}

/** Settings: make a new recovery phrase, or a first one when set-up skipped it. */
export function NewRecoveryPhrase({
  open,
  onOpenChange,
  hadRecovery,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hadRecovery: boolean;
}) {
  const form = useNewPhraseForm({ active: open, hadRecovery, onDone: () => onOpenChange(false) });
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(o) => {
        if (!o && form.busy) return;
        onOpenChange(o);
      }}
      title={form.title}
      description={form.description}
      footer={form.footer(
        <Button variant="outline" className={btn} onClick={() => onOpenChange(false)} disabled={form.busy}>
          Cancel
        </Button>,
      )}
      dirty={form.dirty}
      discardLabel="Close without saving the new words?"
    >
      {form.body}
    </ResponsiveDialog>
  );
}
