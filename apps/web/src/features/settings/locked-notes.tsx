"use client";
// Settings → Security → Locked notes and Diary (design: locked-notes.html, lockedCard(); fingerprint-lock.html,
// drawS()). Before set-up it offers set-up; after, it changes the passphrase, adds and removes fingerprint devices,
// turns the Diary lock on and off, sets the auto-lock, makes a new recovery phrase (or a first one, if set-up skipped
// it), locks now while open, and resets as the last resort. Everything about the passphrase runs in this browser.
import { changePassphrase, passphraseLongEnough, UnsupportedKdfError, WrongPassphraseError } from "@gawi/notes-core";
import { useQueryClient } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useNotes } from "@/features/notes/api";
import { mmss, useLockNow } from "@/features/notes/locked/lock-bar";
import { dropDiaryCaches, useLockCountdown, useNoteLock } from "@/features/notes/locked/lock-store";
import { NewRecoveryPhrase } from "@/features/notes/locked/new-phrase";
import { btn } from "@/features/notes/locked/parts";
import {
  enrolPasskey,
  PasskeyCancelledError,
  prfSupported,
  rememberCredentialId,
  rememberedCredentialId,
} from "@/features/notes/locked/passkey";
import { FieldMessage, PassphraseInput } from "@/features/notes/locked/passphrase-input";
import { PassphraseMeter } from "@/features/notes/locked/passphrase-meter";
import { PixelFinger } from "@/features/notes/locked/pixel-finger";
import { PixelLock } from "@/features/notes/locked/pixel-lock";
import { ResetLockedNotes } from "@/features/notes/locked/reset-dialog";
import { LockedNotesSetup } from "@/features/notes/locked/setup-dialog";
import { UnlockCard } from "@/features/notes/locked/unlock-card";
import {
  fetchVault,
  toVaultBlob,
  usablePasskeys,
  useAddPasskey,
  usePatchVault,
  useRemovePasskey,
  useVault,
  VAULT_KEY,
  type Vault,
  type VaultPasskey,
} from "@/features/notes/locked/vault-api";
import { clearWrongTries, recordWrongTry, waitEndsAt } from "@/features/notes/locked/wrong-tries";
import { ApiError, type Preferences, useMe } from "@/lib/api";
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
      Locked notes and Diary
      {on && <span className="rounded-md bg-ok-bg px-1.5 py-0.5 font-medium text-ok text-xs">On</span>}
    </span>
  );
}

/** A row label with the small "New" tag the design gives the fingerprint and Diary rows. */
function NewLabel({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {children}
      <span className="rounded-[5px] border border-ok/40 px-1 font-semibold text-[10.5px] text-ok leading-4">New</span>
    </span>
  );
}

export function LockedNotesCard() {
  const vault = useVault();
  const savePrefs = useSavePreferences();
  const [setup, setSetup] = useState(false);
  // Set-up opened by "Lock Diary too": the Diary lock goes on only once set-up has finished.
  const diaryAfterSetup = useRef(false);

  // One set-up dialog for both cards: finishing it swaps the Off card for the On card, and it must stay open.
  const setupDialog = (
    <LockedNotesSetup
      open={setup}
      onOpenChange={(o) => {
        setSetup(o);
        if (!o) diaryAfterSetup.current = false;
      }}
      onDone={() => {
        if (diaryAfterSetup.current) savePrefs.mutate({ diaryLock: true });
        diaryAfterSetup.current = false;
      }}
    />
  );
  const startSetup = (forDiary: boolean) => {
    diaryAfterSetup.current = forDiary;
    setSetup(true);
  };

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
              <Button size="sm" className={rowBtn} onClick={() => startSetup(false)}>
                Set up locked notes
              </Button>
            }
          />
          <DiaryLockRow hasVault={false} onSetUp={() => startSetup(true)} />
        </Section>
        {setupDialog}
      </>
    );
  return (
    <>
      <OnCard vault={vault.data} />
      {setupDialog}
    </>
  );
}

function OnCard({ vault }: { vault: Vault }) {
  const { hasRecovery, recoveryCreatedAt } = vault;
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
          hint="Opens your locked notes and Diary. Different from your account password."
          control={
            <Button variant="outline" size="sm" className={rowBtn} onClick={() => setDialog("pass")}>
              Change passphrase
            </Button>
          }
        />
        <FingerprintRow vault={vault} />
        <DiaryLockRow hasVault />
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
            hint={`${recoveryCreatedAt ? `Made ${day(recoveryCreatedAt)}. ` : ""}Opens your notes and Diary if you forget the passphrase.`}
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

/**
 * Fingerprint devices: each with when it was added and Remove, and "Add this Mac" / "Add this phone" unless this
 * browser has no fingerprint unlock or its device is already listed.
 */
function FingerprintRow({ vault }: { vault: Vault }) {
  const remove = useRemovePasskey();
  // Browser-only facts, read after mount (localStorage isn't reactive, so add and remove update `remembered`).
  const [prf, setPrf] = useState(false);
  const [remembered, setRemembered] = useState<string | null>(null);
  const [device, setDevice] = useState<"Mac" | "phone">("Mac");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<VaultPasskey | null>(null);

  useEffect(() => {
    let alive = true;
    void prfSupported().then((ok) => alive && setPrf(ok));
    setRemembered(rememberedCredentialId());
    setDevice(window.matchMedia("(pointer: coarse)").matches ? "phone" : "Mac");
    return () => {
      alive = false;
    };
  }, []);

  const rows = vault.passkeys ?? [];
  const here = remembered !== null && rows.some((r) => r.credentialId === remembered);

  function confirmRemove(row: VaultPasskey) {
    remove.mutate(row.id, {
      onSuccess: () => {
        if (row.credentialId === rememberedCredentialId()) {
          rememberCredentialId(null);
          setRemembered(null);
        }
        toast(`${row.name} removed. It can't unlock with a fingerprint any more.`);
      },
      onError: (e) => toast.error(e.message),
    });
  }

  return (
    <>
      <Row
        label={<NewLabel>Fingerprint</NewLabel>}
        hint={
          rows.length
            ? "Unlock with Touch ID or your phone's fingerprint on these devices."
            : "Unlock with Touch ID or your phone's fingerprint instead of typing the passphrase. Set it up on each device."
        }
        control={
          prf && !here ? (
            <Button variant="outline" size="sm" className={rowBtn} onClick={() => setAdding(true)}>
              Add this {device}
            </Button>
          ) : null
        }
      >
        {rows.length > 0 && (
          <ul className="mt-2 grid gap-1.5">
            {rows.map((r) => (
              <li
                key={r.id}
                data-testid="fingerprint-device"
                className="flex items-center gap-2 rounded-lg border px-2.5 py-1 text-[13px]"
              >
                <PixelFinger className="text-muted-foreground" />
                <span className="min-w-0 truncate font-medium">{r.name}</span>
                <span className="flex-1 whitespace-nowrap text-muted-foreground text-xs">Added {day(r.createdAt)}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs max-sm:h-11"
                  aria-label={`Remove ${r.name}`}
                  disabled={remove.isPending}
                  onClick={() => setRemoving(r)}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Row>
      <AddFingerprint open={adding} onOpenChange={setAdding} device={device} onAdded={(id) => setRemembered(id)} />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove ${removing?.name ?? "this device"}?`}
        description="It won't be able to unlock with a fingerprint any more."
        confirmLabel="Remove"
        onConfirm={() => removing && confirmRemove(removing)}
      />
    </>
  );
}

/**
 * Adds this device: the passphrase once (checked here, before any prompt), then the browser's fingerprint prompt.
 * A cancelled prompt says nothing and leaves the dialog open. A wrong passphrase counts towards the same wait as
 * the unlock card and Change passphrase; nothing else does (cancel, unsupported device, already added, API errors).
 */
function AddFingerprint({
  open,
  onOpenChange,
  device,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  device: "Mac" | "phone";
  onAdded: (credentialId: string) => void;
}) {
  const qc = useQueryClient();
  const me = useMe();
  const add = useAddPasskey();
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) return;
    setPass("");
    setBusy(false);
    setError("");
  }, [open]);

  async function save() {
    const user = me.data?.user;
    if (!pass || busy || !user) return;
    const wait = waitEndsAt();
    if (wait) return setError(`Too many tries. Try again in ${secs(wait)} seconds.`);
    setBusy(true);
    setError("");
    try {
      // Check the passphrase against the vault as it is now (it may have changed on another device).
      const v = await qc.fetchQuery({ queryKey: VAULT_KEY, queryFn: fetchVault, staleTime: 0 });
      if (!v) throw new Error("Locked notes aren't set up any more.");
      const enrolled = await enrolPasskey({
        vault: toVaultBlob(v),
        passphrase: pass,
        userId: user.id,
        userName: user.email,
        existing: usablePasskeys(v),
      });
      // The passphrase was right (enrolPasskey checks it before the prompt), so the wait starts over.
      clearWrongTries();
      await add.mutateAsync(enrolled);
      rememberCredentialId(enrolled.credentialId);
      onAdded(enrolled.credentialId);
      toast("Fingerprint added");
      onOpenChange(false);
    } catch (e) {
      if (e instanceof PasskeyCancelledError) return;
      if (e instanceof WrongPassphraseError) {
        const ends = recordWrongTry();
        return setError(
          ends
            ? `Too many tries. Try again in ${secs(ends)} seconds.`
            : "That passphrase didn't open your notes. Check for typos, spaces and caps lock.",
        );
      }
      setError(
        e instanceof UnsupportedKdfError
          ? "This browser can't open locked notes. Try another browser."
          : e instanceof Error
            ? e.message
            : "Couldn't add it. Try again.",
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
      title="Add fingerprint"
      description={`Enter your passphrase once, then touch the sensor on your ${device}.`}
      footer={
        <>
          <Button variant="outline" className={btn} onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="ln-add-fp" className={btn} disabled={!pass || busy}>
            {busy ? "Adding…" : "Continue"}
          </Button>
        </>
      }
    >
      <form
        id="ln-add-fp"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="grid gap-1.5"
      >
        <Label htmlFor="ln-add-pass">Passphrase</Label>
        <PassphraseInput
          id="ln-add-pass"
          autoComplete="current-password"
          value={pass}
          onChange={(e) => {
            setPass(e.target.value);
            setError("");
          }}
          aria-invalid={!!error}
          aria-describedby="ln-add-msg"
          autoFocus
        />
        <FieldMessage id="ln-add-msg">{error}</FieldMessage>
      </form>
    </ResponsiveDialog>
  );
}

/**
 * "Lock Diary too". With no vault, turning it on opens set-up (`onSetUp`) and it goes on only when set-up finishes.
 * Turning it off while locked shows the unlock card first, and goes off only once that has unlocked.
 */
function DiaryLockRow({ hasVault, onSetUp }: { hasVault: boolean; onSetUp?: () => void }) {
  const prefs = usePreferences();
  const save = useSavePreferences();
  const { unlocked } = useNoteLock();
  const qc = useQueryClient();
  const id = useId();
  const [asking, setAsking] = useState(false);
  const on = hasVault && prefs.diaryLock;

  useEffect(() => {
    if (!asking || !unlocked) return;
    setAsking(false);
    save.mutate({ diaryLock: false });
  }, [asking, unlocked, save]);

  function change(next: boolean) {
    if (!hasVault) return next && onSetUp?.();
    if (!next && !unlocked) return setAsking(true);
    // Failures are toasted by useSavePreferences, which also puts the old value back.
    save.mutate(
      { diaryLock: next },
      {
        // Going on while notes are locked: Diary is locked from now on, so a hidden Diary page drops what it holds.
        onSuccess: () => {
          if (next && !unlocked) dropDiaryCaches(qc);
        },
      },
    );
  }

  return (
    <>
      <Row
        label={<NewLabel>Lock Diary too</NewLabel>}
        htmlFor={id}
        hint="Diary asks for your fingerprint or passphrase before it opens, and locks with your notes. Entries stay readable by search and Review; this keeps out people using your device."
        control={
          <Switch
            id={id}
            aria-label="Lock Diary too"
            checked={on}
            disabled={save.isPending}
            onCheckedChange={change}
            // Same look; its invisible hit area grows to about 44px tall on phones.
            className="max-sm:after:-inset-y-3.5"
          />
        }
      />
      <ResponsiveDialog
        open={asking}
        onOpenChange={setAsking}
        title="Unlock first"
        description="Turning this off opens Diary without asking, so unlock with your fingerprint or passphrase first."
      >
        <UnlockCard kind="diary" />
      </ResponsiveDialog>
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
