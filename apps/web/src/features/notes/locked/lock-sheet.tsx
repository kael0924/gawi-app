"use client";
// Locking a note and removing a lock (design: locked-notes.html, lock). Lock this note goes, as needed, through:
// photos (they must go first) → first-time set-up → unlock → the confirm, which says the title and tags stay
// readable and older backups keep the readable text until they expire. The note's current text is sealed here
// first and only then sent, so a failure leaves the note exactly as it was.
import { UnsupportedKdfError, WrongPassphraseError } from "@gawi/notes-core";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, FileText, History, Image, Lock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useAttachments } from "@/features/files/api";
import { ApiError } from "@/lib/api";
import { type Note, useLockNote } from "../api";
import { LockedError, type TiptapDoc, useNoteLock } from "./lock-store";
import { btn, Point } from "./parts";
import { FieldMessage, PassphraseInput } from "./passphrase-input";
import { LockedNotesSetup } from "./setup-dialog";
import { useVault } from "./vault-api";
import { clearWrongTries, recordWrongTry, waitEndsAt } from "./wrong-tries";

const errorText = (e: unknown, fallback: string) =>
  e instanceof LockedError
    ? "Locked notes locked again before this finished. Unlock them and try again."
    : e instanceof Error && e.message
      ? e.message
      : fallback;

/**
 * Asks for the passphrase in a sheet, for actions that need the key while locked notes are locked (locking a note,
 * starting a new locked note). Wrong tries share the unlock card's count and wait.
 */
export function UnlockSheet({
  open,
  onOpenChange,
  description,
  submitLabel = "Unlock",
  onUnlocked,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  description: string;
  submitLabel?: string;
  onUnlocked: () => void;
}) {
  const { unlock } = useNoteLock();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) return;
    setValue("");
    setError("");
    setBusy(false);
  }, [open]);

  async function submit() {
    if (busy || !value) return;
    const wait = waitEndsAt();
    if (wait) {
      setError(`Too many tries. Try again in ${Math.ceil((wait - Date.now()) / 1000)} seconds.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await unlock(value);
      clearWrongTries();
      setValue("");
      onUnlocked();
    } catch (e) {
      if (e instanceof WrongPassphraseError) {
        const ends = recordWrongTry();
        setError(
          ends
            ? `Too many tries. Try again in ${Math.ceil((ends - Date.now()) / 1000)} seconds.`
            : "That passphrase didn't open your notes. Check for typos, spaces and caps lock.",
        );
        window.setTimeout(() => input.current?.select(), 0);
      } else if (e instanceof UnsupportedKdfError) {
        setError("This browser can't open locked notes. Open Gawi in another browser.");
      } else {
        setError(errorText(e, "Couldn't open your notes. Try again."));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title="Unlock first"
      description={description}
      footer={
        <>
          <Button variant="outline" className={btn} onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="ln-unlock-sheet" className={btn} disabled={busy || !value}>
            {busy ? "Unlocking…" : submitLabel}
          </Button>
        </>
      }
    >
      <form
        id="ln-unlock-sheet"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="grid gap-1.5"
      >
        <Label htmlFor="ln-unlock-sheet-pass" className="sr-only">
          Passphrase
        </Label>
        <PassphraseInput
          ref={input}
          id="ln-unlock-sheet-pass"
          autoComplete="current-password"
          placeholder="Passphrase"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError("");
          }}
          aria-invalid={!!error}
          aria-describedby="ln-unlock-sheet-msg"
          autoFocus
        />
        <FieldMessage id="ln-unlock-sheet-msg">{error}</FieldMessage>
      </form>
    </ResponsiveDialog>
  );
}

type Step = "photos" | "setup" | "unlock" | "confirm";

/**
 * Lock this note. `prepare` stops the note's pending plain save and returns the editor's current doc (never the
 * cached copy, which is from when the note was opened) with the updatedAt this device last saw; a stale one makes
 * the server refuse the lock (409). `onFailed` gets the error: the editor shows the conflict bar for a 409, or
 * gives the edits back to autosave.
 */
export function LockFlow({
  ws,
  note,
  title,
  open,
  onOpenChange,
  prepare,
  onFailed,
}: {
  ws: string;
  note: Note;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prepare: () => Promise<{ doc: TiptapDoc; expectedUpdatedAt: string } | null>;
  onFailed: (error: unknown) => void;
}) {
  const { unlocked, seal } = useNoteLock();
  const vault = useVault();
  const files = useAttachments(ws, "note", note.id);
  const lockNote = useLockNote(ws);
  const qc = useQueryClient();
  const [step, setStep] = useState<Step | null>(null);
  const [busy, setBusy] = useState(false);
  // Shown on the set-up's Ready step once the lock went through.
  const [lockedTitle, setLockedTitle] = useState<string | undefined>(undefined);
  const name = title || "Untitled";

  // Pick the first step when opened, once the vault and the note's files are known.
  useEffect(() => {
    if (!open) {
      setStep(null);
      return;
    }
    if (step || vault.isPending || files.isPending) return;
    if ((files.data?.length ?? 0) > 0) setStep("photos");
    else if (!vault.data) setStep("setup");
    else if (!unlocked) setStep("unlock");
    else setStep("confirm");
  }, [open, step, vault.isPending, vault.data, files.isPending, files.data, unlocked]);

  const close = () => {
    setStep(null);
    onOpenChange(false);
  };

  /** Seal first, then send: if sealing fails, nothing reaches the server and the note is unchanged. */
  async function lock(): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    try {
      const ready = await prepare();
      if (!ready) throw new Error("The note isn't ready yet. Try again.");
      const sealed = await seal(ready.doc, note.id);
      await lockNote.mutateAsync({ id: note.id, ...sealed, expectedUpdatedAt: ready.expectedUpdatedAt });
      toast(`"${name}" is locked. Only your passphrase opens it now.`);
      return true;
    } catch (e) {
      onFailed(e);
      if (e instanceof ApiError && e.status === 409 && e.body.updatedAt) {
        // Changed somewhere else: close so the conflict bar in the note can be used to pick a version.
        close();
        toast.error("This note changed somewhere else. Choose a version, then lock it.");
        return false;
      }
      if (e instanceof ApiError && e.status === 409) qc.invalidateQueries({ queryKey: ["files", ws, "note", note.id] });
      toast.error(errorText(e, "Couldn't lock this note. Try again."));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const list = files.data ?? [];
  const images = list.length > 0 && list.every((f) => f.contentType.startsWith("image/"));
  const what = images ? (list.length === 1 ? "1 photo" : `${list.length} photos`) : `${list.length} photos and files`;

  return (
    <>
      <ResponsiveDialog
        open={step === "photos"}
        onOpenChange={(o) => !o && close()}
        title="Remove photos to lock this note"
        description={`"${name}" has ${what}. Gawi can't encrypt files yet, so a locked note can't keep them.`}
        footer={
          <>
            <Button variant="outline" className={btn} onClick={close}>
              Cancel
            </Button>
            <Button
              className={btn}
              onClick={() => {
                close();
                window.setTimeout(
                  () => document.getElementById("note-files")?.scrollIntoView({ behavior: "smooth", block: "center" }),
                  250,
                );
              }}
            >
              Show photos in the note
            </Button>
          </>
        }
      >
        <ul className="grid overflow-hidden rounded-lg border text-[13px]">
          {list.map((f) => (
            <li key={f.id} className="flex items-center gap-2 border-t px-2.5 py-2 first:border-t-0">
              {f.contentType.startsWith("image/") ? (
                <Image className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              ) : (
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              )}
              <span className="truncate">{f.name}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2.5 text-[13px] text-muted-foreground">
          Download or move the photos first if you want to keep them, then remove them from the note.
        </p>
      </ResponsiveDialog>

      <UnlockSheet
        open={step === "unlock"}
        onOpenChange={(o) => !o && close()}
        description="Enter your passphrase so Gawi can lock this note with the same key as your other locked notes."
        onUnlocked={() => setStep("confirm")}
      />

      <ResponsiveDialog
        open={step === "confirm"}
        onOpenChange={(o) => !o && !busy && close()}
        title={`Lock "${name}"?`}
        footer={
          <>
            <Button variant="outline" className={btn} onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button
              className={btn}
              disabled={busy}
              onClick={async () => {
                if (await lock()) close();
              }}
              data-testid="lock-note-confirm"
            >
              <Lock /> {busy ? "Locking…" : "Lock note"}
            </Button>
          </>
        }
      >
        <div className="grid gap-2.5 text-sm">
          <Point icon={<Lock />}>
            <b>The text is encrypted on this device</b> and the readable copy is deleted from Gawi's database.
          </Point>
          <Point icon={<Eye />}>
            <b>The title "{name}" and its tags stay readable.</b> Rename it now if the title gives something away.
          </Point>
          <Point icon={<History />}>
            <b>Older copies:</b> backups made before today still hold the readable text until those backups expire on
            their own.
          </Point>
        </div>
      </ResponsiveDialog>

      {/* First-time set-up. It stays mounted through the unlock it does, so its Ready step can show. */}
      <LockedNotesSetup
        open={step === "setup"}
        onOpenChange={(o) => {
          if (o) return;
          setLockedTitle(undefined);
          close();
        }}
        onDone={async () => {
          if (await lock()) setLockedTitle(title);
        }}
        noteTitle={lockedTitle}
      />
    </>
  );
}

/** Remove lock: the note is stored as readable text again. `onConfirm` saves the latest text, then unlocks. */
export function RemoveLockSheet({
  open,
  onOpenChange,
  title,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title="Remove the lock?"
      description={`"${title || "Untitled"}" will be stored as readable text again, like your other notes, and will show up in search.`}
      footer={
        <>
          <Button variant="outline" className={btn} onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button
            className={btn}
            disabled={busy}
            data-testid="remove-lock-confirm"
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
                onOpenChange(false);
                toast("Lock removed");
              } catch (e) {
                toast.error(errorText(e, "Couldn't remove the lock. Try again."));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Removing…" : "Remove lock"}
          </Button>
        </>
      }
    >
      {null}
    </ResponsiveDialog>
  );
}

/** Remove lock asked for while locked notes are locked. */
export function UnlockFirst({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Unlock first"
      description="Open your locked notes with your passphrase, then remove the lock."
      footer={
        <Button className={btn} onClick={() => onOpenChange(false)}>
          OK
        </Button>
      }
    >
      {null}
    </ResponsiveDialog>
  );
}
