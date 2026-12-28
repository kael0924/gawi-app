"use client";
// Settings → Security → Locked notes (design: locked-notes.html, lockedCard()). Before set-up it offers set-up; after,
// it changes the passphrase, sets the auto-lock, makes a new recovery phrase (or a first one, if set-up skipped it),
// locks now while open, and resets as the last resort. Everything about the passphrase runs in this browser.
import { changePassphrase, passphraseLongEnough, UnsupportedKdfError, WrongPassphraseError } from "@gawi/notes-core";
import { useQueryClient } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useNotes } from "@/features/notes/api";
import { mmss, useLockNow } from "@/features/notes/locked/lock-bar";
import { useLockCountdown, useNoteLock } from "@/features/notes/locked/lock-store";
import { NewRecoveryPhrase } from "@/features/notes/locked/new-phrase";
import { btn } from "@/features/notes/locked/parts";
import { FieldMessage, PassphraseInput } from "@/features/notes/locked/passphrase-input";
import { PassphraseMeter } from "@/features/notes/locked/passphrase-meter";
import { PixelLock } from "@/features/notes/locked/pixel-lock";
import { ResetLockedNotes } from "@/features/notes/locked/reset-dialog";
import { LockedNotesSetup } from "@/features/notes/locked/setup-dialog";
import { fetchVault, toVaultBlob, usePatchVault, useVault, VAULT_KEY } from "@/features/notes/locked/vault-api";
import { clearWrongTries, recordWrongTry, waitEndsAt } from "@/features/notes/locked/wrong-tries";
import { ApiError, type Preferences } from "@/lib/api";
import { usePreferences, useSavePreferences } from "@/lib/preferences";
import { Row, Section } from "./parts";

type AutoLock = Preferences["notesAutoLock"];
const AUTO_LOCK: { value: AutoLock; label: string }[] = [
  { value: "1m", label: "After 1 minute" },
  { value: "5m", label: "After 5 minutes" },
  { value: "15m", label: "After 15 minutes" },
  { value: "blur", label: "When I leave the tab" },
];

/** Settings buttons are small on desktop; 44px tall on phones. */
const rowBtn = "max-sm:h-11 max-sm:px-3.5";

const secs = (until: number) => Math.max(1, Math.ceil((until - Date.now()) / 1000));
const day = (d: string) => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function Heading({ on }: { on: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <PixelLock />
      Locked notes
      {on && <span className="rounded-md bg-ok-bg px-1.5 py-0.5 font-medium text-ok text-xs">On</span>}
    </span>
  );
}

export function LockedNotesCard() {
  const vault = useVault();
  const [setup, setSetup] = useState(false);

  if (vault.isPending) return <Skeleton className="h-56 rounded-xl" />;
  if (vault.isError)
    return (
      <Section title={<Heading on={false} />}>
        <p className="px-5 py-4 text-destructive-text text-sm">{vault.error.message}</p>
      </Section>
    );
  if (!vault.data)
    return (
      <>
        <Section
          title={<Heading on={false} />}
          description="Lock notes with a passphrase only you know. Gawi can't read them, and can't reset the passphrase if you forget it."
        >
          <Row
            label="Off"
            hint="Locked notes work in your Personal space."
            control={
              <Button size="sm" className={rowBtn} onClick={() => setSetup(true)}>
                Set up locked notes
              </Button>
            }
          />
        </Section>
        <LockedNotesSetup open={setup} onOpenChange={setSetup} />
      </>
    );
  return <OnCard hasRecovery={vault.data.hasRecovery} recoveryCreatedAt={vault.data.recoveryCreatedAt} />;
}

function OnCard({ hasRecovery, recoveryCreatedAt }: { hasRecovery: boolean; recoveryCreatedAt: string | null }) {
  const { workspaces } = useWorkspace();
  const personal = workspaces.find((w) => w.kind === "personal");
  const notes = useNotes(personal?.id, { sort: "updated" });
  const count = (notes.data ?? []).filter((n) => n.locked).length;
  const { unlocked } = useNoteLock();
  const prefs = usePreferences();
  const savePrefs = useSavePreferences();
  const autoId = useId();
  const [dialog, setDialog] = useState<"pass" | "phrase" | "reset" | null>(null);
  const close = (o: boolean) => !o && setDialog(null);

  const summary = !notes.data
    ? "They are encrypted on your devices before they are saved."
    : count === 0
      ? "No notes are locked yet. Open a note in Personal and choose Lock this note from its menu."
      : `${count} note${count === 1 ? " is" : "s are"} locked in Personal. They are encrypted on your devices before they are saved.`;

  return (
    <>
      <Section title={<Heading on />} description={summary}>
        <Row
          label="Passphrase"
          hint="Opens all your locked notes. Different from your account password."
          control={
            <Button variant="outline" size="sm" className={rowBtn} onClick={() => setDialog("pass")}>
              Change passphrase
            </Button>
          }
        />
        <Row
          label="Lock automatically"
          htmlFor={autoId}
          hint="After this long without activity, and always in every tab at once."
          control={
            <Select
              value={prefs.notesAutoLock}
              // Failures are toasted by useSavePreferences, which also puts the old choice back.
              disabled={savePrefs.isPending}
              onValueChange={(v) => savePrefs.mutate({ notesAutoLock: v as AutoLock })}
            >
              <SelectTrigger id={autoId} className="w-48 max-sm:data-[size=default]:h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {AUTO_LOCK.map((o) => (
                  <SelectItem key={o.value} value={o.value} className="max-sm:min-h-11">
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        />
        {hasRecovery ? (
          <Row
            label="Recovery phrase"
            hint={`${recoveryCreatedAt ? `Made ${day(recoveryCreatedAt)}. ` : ""}Opens your notes if you forget the passphrase.`}
            control={
              <Button variant="outline" size="sm" className={rowBtn} onClick={() => setDialog("phrase")}>
                Make a new one
              </Button>
            }
          />
        ) : (
          <Row
            label="Recovery phrase"
            hint={
              <span className="mt-1 flex items-start gap-1.5 text-warn">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                You have no recovery phrase. If you forget your passphrase, your locked notes are gone.
              </span>
            }
            control={
              <Button size="sm" className={rowBtn} onClick={() => setDialog("phrase")}>
                Make one
              </Button>
            }
          />
        )}
        {unlocked && <OpenRow />}
        <Row
          label="Reset locked notes"
          hint="Deletes every locked note and the passphrase. Use this only if you lost both the passphrase and the recovery phrase."
          control={
            <Button
              variant="ghost"
              size="sm"
              className={`${rowBtn} text-destructive-text hover:text-destructive-text`}
              onClick={() => setDialog("reset")}
            >
              Reset
            </Button>
          }
        />
      </Section>
      <ChangePassphrase open={dialog === "pass"} onOpenChange={close} hasRecovery={hasRecovery} />
      <NewRecoveryPhrase open={dialog === "phrase"} onOpenChange={close} hadRecovery={hasRecovery} />
      <ResetLockedNotes open={dialog === "reset"} onOpenChange={close} />
    </>
  );
}

/** While locked notes are open here: when they lock, and Lock now. Ticks every second, so it stays a leaf. */
function OpenRow() {
  const msLeft = useLockCountdown();
  const { lockNow, busy } = useLockNow();
  return (
    <Row
      label="Locked notes are open"
      hint={
        msLeft === null ? (
          "They lock when you leave the tab."
        ) : (
          <>
            Locks in <span className="tabular-nums">{mmss(msLeft)}</span>.
          </>
        )
      }
      control={
        <Button variant="outline" size="sm" className={rowBtn} onClick={() => void lockNow()} disabled={busy}>
          <PixelLock /> Lock now
        </Button>
      }
    />
  );
}

/**
 * Change passphrase: unwrap the notes key with the current one and wrap it with the new one, here in the browser.
 * The notes aren't re-encrypted and the recovery phrase keeps working. Wrong tries share the unlock card's wait.
 */
function ChangePassphrase({
  open,
  onOpenChange,
  hasRecovery,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasRecovery: boolean;
}) {
  const qc = useQueryClient();
  const patch = usePatchVault();
  const [p0, setP0] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [wrong, setWrong] = useState("");

  useEffect(() => {
    if (open) return;
    setP0("");
    setP1("");
    setP2("");
    setBusy(false);
    setError("");
    setWrong("");
  }, [open]);

  const same = !!p1 && p1 === p0;
  const ok = !!p0 && passphraseLongEnough(p1) && p1 === p2 && !same;

  async function save() {
    if (!ok || busy) return;
    const wait = waitEndsAt();
    if (wait) return setWrong(`Too many tries. Try again in ${secs(wait)} seconds.`);
    setBusy(true);
    setError("");
    setWrong("");
    try {
      // Re-wrap against the vault as it is now; on a conflict, fetch again and re-wrap (never resend an old wrap).
      for (let attempt = 0; ; attempt++) {
        const v = await qc.fetchQuery({ queryKey: VAULT_KEY, queryFn: fetchVault, staleTime: 0 });
        if (!v) throw new Error("Locked notes aren't set up any more.");
        const next = await changePassphrase(toVaultBlob(v), { passphrase: p0 }, p1);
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
      clearWrongTries();
      toast(hasRecovery ? "Passphrase changed. Your recovery phrase still works." : "Passphrase changed.");
      onOpenChange(false);
    } catch (e) {
      if (e instanceof WrongPassphraseError) {
        const ends = recordWrongTry();
        setWrong(
          ends
            ? `Too many tries. Try again in ${secs(ends)} seconds.`
            : "That passphrase didn't open your notes. Check for typos, spaces and caps lock.",
        );
      } else
        setError(
          e instanceof UnsupportedKdfError
            ? "This browser can't open locked notes. Try another browser."
            : e instanceof ApiError && e.status === 409
              ? "Locked notes changed on another device. Try again."
              : e instanceof Error
                ? e.message
                : "Couldn't change it. Try again.",
        );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(o) => {
        if (!o && busy) return;
        onOpenChange(o);
      }}
      title="Change passphrase"
      description={`Your notes are not re-encrypted, so this is quick.${hasRecovery ? " Your recovery phrase keeps working." : ""}`}
      footer={
        <>
          <Button variant="outline" className={btn} onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="ln-change-pass" className={btn} disabled={!ok || busy}>
            {busy ? "Changing…" : "Change passphrase"}
          </Button>
        </>
      }
      dirty={p0 !== "" || p1 !== ""}
      discardLabel="Stop changing the passphrase?"
    >
      <form
        id="ln-change-pass"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="grid gap-3"
      >
        <div className="grid gap-1.5">
          <Label htmlFor="ln-cp0">Current passphrase</Label>
          <PassphraseInput
            id="ln-cp0"
            autoComplete="current-password"
            value={p0}
            onChange={(e) => {
              setP0(e.target.value);
              setWrong("");
            }}
            aria-invalid={!!wrong}
            aria-describedby="ln-cp0-msg"
            autoFocus
          />
          <FieldMessage id="ln-cp0-msg">{wrong}</FieldMessage>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ln-cp1">New passphrase</Label>
          <PassphraseInput
            id="ln-cp1"
            autoComplete="new-password"
            value={p1}
            onChange={(e) => setP1(e.target.value)}
            aria-describedby="ln-cp1-meter"
          />
          <PassphraseMeter value={p1} id="ln-cp1-meter" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ln-cp2">Type it again</Label>
          <PassphraseInput
            id="ln-cp2"
            autoComplete="new-password"
            value={p2}
            onChange={(e) => setP2(e.target.value)}
            aria-invalid={!!p2 && p2 !== p1}
            aria-describedby="ln-cp2-msg"
          />
          <FieldMessage id="ln-cp2-msg">
            {same ? "That's the passphrase you have now." : p2 && p2 !== p1 ? "These don't match yet." : ""}
          </FieldMessage>
        </div>
        <FieldMessage>{error}</FieldMessage>
      </form>
    </ResponsiveDialog>
  );
}
