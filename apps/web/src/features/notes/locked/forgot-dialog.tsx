"use client";
import {
  changePassphrase,
  normalizeRecoveryPhrase,
  passphraseLongEnough,
  UnsupportedKdfError,
  unlockWithRecovery,
  WrongRecoveryPhraseError,
} from "@gawi/notes-core";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ApiError } from "@/lib/api";
import { useNoteLock } from "./lock-store";
import { btn, Warn } from "./parts";
import { FieldMessage, PassphraseInput } from "./passphrase-input";
import { PassphraseMeter } from "./passphrase-meter";
import { useResetForm } from "./reset-dialog";
import { fetchVault, toVaultBlob, usePatchVault, useVault, VAULT_KEY } from "./vault-api";
import { clearWrongTries } from "./wrong-tries";

type Tab = "phrase" | "reset";

/**
 * Forgot passphrase: the recovery phrase first (then a new passphrase, which also opens the notes), and Reset as the
 * last resort on the second tab. The phrase is checked here in the browser against the vault; nothing about it is
 * sent to Gawi. Only the new passphrase wrap is saved.
 */
export function ForgotPassphrase({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const qc = useQueryClient();
  const vault = useVault();
  const patch = usePatchVault();
  const { unlock } = useNoteLock();

  const [tab, setTab] = useState<Tab>("phrase");
  const [step, setStep] = useState<1 | 2>(1);
  const [phrase, setPhrase] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const reset = useResetForm({ active: open && tab === "reset", onDone: () => onOpenChange(false) });

  useEffect(() => {
    if (open) return;
    setTab("phrase");
    setStep(1);
    setPhrase("");
    setP1("");
    setP2("");
    setBusy(false);
    setError("");
  }, [open]);

  const noRecovery = vault.data != null && vault.data.wrappedByRecovery === null;

  async function checkPhrase() {
    if (busy) return;
    const words = normalizeRecoveryPhrase(phrase);
    const n = words ? words.split(" ").length : 0;
    if (n !== 12) return setError(`That is ${n} word${n === 1 ? "" : "s"}. The phrase has 12.`);
    setBusy(true);
    setError("");
    try {
      const v = await qc.fetchQuery({ queryKey: VAULT_KEY, queryFn: fetchVault, staleTime: 0 });
      if (!v) throw new Error("Locked notes aren't set up any more.");
      // The pure check from notes-core: it doesn't open the notes yet, so nothing behind this dialog changes.
      await unlockWithRecovery(toVaultBlob(v), words);
      setStep(2);
    } catch (e) {
      setError(
        e instanceof WrongRecoveryPhraseError
          ? "Those words don't match your recovery phrase. Check the order and spelling."
          : e instanceof UnsupportedKdfError
            ? "This browser can't open locked notes. Try another browser."
            : e instanceof Error
              ? e.message
              : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const passOk = passphraseLongEnough(p1) && p1 === p2;

  async function saveNew() {
    if (!passOk || busy) return;
    setBusy(true);
    setError("");
    const words = normalizeRecoveryPhrase(phrase);
    try {
      // Re-wrap against the vault as it is now; on a conflict, fetch again and re-wrap (never resend an old wrap).
      for (let attempt = 0; ; attempt++) {
        const v = await qc.fetchQuery({ queryKey: VAULT_KEY, queryFn: fetchVault, staleTime: 0 });
        if (!v) throw new Error("Locked notes aren't set up any more.");
        const next = await changePassphrase(toVaultBlob(v), { recoveryPhrase: words }, p1);
        try {
          await patch.mutateAsync({
            kdf: next.kdf,
            kdfParams: next.kdfParams,
            salt: next.salt,
            wrappedByPassphrase: next.wrappedByPassphrase,
            expectedUpdatedAt: v.updatedAt,
          });
          break;
        } catch (e) {
          if (e instanceof ApiError && e.status === 409 && attempt === 0) continue;
          throw e;
        }
      }
      await unlock(p1); // also proves the new wrap opens the notes
      clearWrongTries();
      toast("New passphrase saved. Your locked notes are open.");
      onOpenChange(false);
    } catch (e) {
      setError(
        e instanceof WrongRecoveryPhraseError
          ? "Your recovery phrase no longer matches. It may have been changed on another device."
          : e instanceof ApiError && e.status === 409
            ? "Locked notes changed on another device. Try again."
            : e instanceof Error
              ? e.message
              : "Couldn't save. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const cancel = (
    <Button variant="outline" className={btn} onClick={() => onOpenChange(false)} disabled={busy}>
      Cancel
    </Button>
  );

  const tabs = (
    <ToggleGroup
      type="single"
      value={tab}
      onValueChange={(v) => {
        if (!v || busy) return;
        setTab(v as Tab);
        setError("");
      }}
      variant="outline"
      aria-label="How to recover"
      className="mb-4 grid w-full grid-cols-2"
    >
      <ToggleGroupItem value="phrase" className="h-11 sm:h-10">
        Use recovery phrase
      </ToggleGroupItem>
      <ToggleGroupItem value="reset" className="h-11 sm:h-10">
        Reset locked notes
      </ToggleGroupItem>
    </ToggleGroup>
  );

  let title = "Forgot your passphrase?";
  let description: string | undefined;
  let body: ReactNode;
  let footer: ReactNode;

  if (tab === "reset") {
    title = "Reset locked notes";
    body = (
      <>
        {tabs}
        {reset.body}
      </>
    );
    footer = reset.footer(cancel);
  } else if (step === 1) {
    body = (
      <>
        {tabs}
        {noRecovery ? (
          <Warn>
            <span>
              <b className="font-medium">You chose not to keep a recovery phrase</b> when you set up locked notes, so
              there are no words to use here. The only way back in is to reset, which deletes your locked notes.
            </span>
          </Warn>
        ) : (
          <form
            id="ln-forgot-phrase"
            onSubmit={(e) => {
              e.preventDefault();
              void checkPhrase();
            }}
            className="grid gap-1.5"
          >
            <Label htmlFor="ln-rp">Your 12-word recovery phrase</Label>
            <Textarea
              id="ln-rp"
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              rows={3}
              placeholder="word word word …"
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              aria-invalid={!!error}
              aria-describedby="ln-rp-help ln-rp-err"
              className="font-mono text-base md:text-base"
            />
            <p id="ln-rp-help" className="text-[13px] text-muted-foreground">
              Words in order, separated by spaces. Capitals don't matter.
            </p>
            <FieldMessage id="ln-rp-err">{error}</FieldMessage>
          </form>
        )}
      </>
    );
    footer = noRecovery ? (
      <>
        {cancel}
        <Button className={btn} onClick={() => setTab("reset")}>
          Go to reset
        </Button>
      </>
    ) : (
      <>
        {cancel}
        <Button type="submit" form="ln-forgot-phrase" className={btn} disabled={busy || !phrase.trim()}>
          {busy ? "Checking…" : "Continue"}
        </Button>
      </>
    );
  } else {
    title = "Choose a new passphrase";
    description = "Your recovery phrase worked. Choose a new passphrase for your locked notes.";
    body = (
      <form
        id="ln-forgot-new"
        onSubmit={(e) => {
          e.preventDefault();
          void saveNew();
        }}
        className="grid gap-3"
      >
        <div className="grid gap-1.5">
          <Label htmlFor="ln-np1">New passphrase</Label>
          <PassphraseInput
            id="ln-np1"
            autoComplete="new-password"
            value={p1}
            onChange={(e) => setP1(e.target.value)}
            aria-describedby="ln-np1-meter"
            autoFocus
          />
          <PassphraseMeter value={p1} id="ln-np1-meter" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ln-np2">Type it again</Label>
          <PassphraseInput
            id="ln-np2"
            autoComplete="new-password"
            value={p2}
            onChange={(e) => setP2(e.target.value)}
            aria-invalid={!!p2 && p2 !== p1}
            aria-describedby="ln-np2-msg"
          />
          <FieldMessage id="ln-np2-msg">{p2 && p2 !== p1 ? "These don't match yet." : ""}</FieldMessage>
        </div>
        <FieldMessage>{error}</FieldMessage>
      </form>
    );
    footer = (
      <>
        {cancel}
        <Button type="submit" form="ln-forgot-new" className={btn} disabled={!passOk || busy}>
          {busy ? "Saving…" : "Save and open notes"}
        </Button>
      </>
    );
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(o) => {
        if (!o && busy) return;
        onOpenChange(o);
      }}
      title={title}
      description={description}
      footer={footer}
      dirty={tab === "phrase" && (phrase !== "" || p1 !== "")}
      discardLabel="Stop recovering?"
    >
      {body}
    </ResponsiveDialog>
  );
}
