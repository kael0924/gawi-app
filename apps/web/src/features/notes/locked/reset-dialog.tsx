"use client";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNotes } from "../api";
import { useNoteLock } from "./lock-store";
import { btn, Warn } from "./parts";
import { FieldMessage } from "./passphrase-input";
import { PixelLock } from "./pixel-lock";
import { useResetVault } from "./vault-api";
import { clearWrongTries } from "./wrong-tries";

const plural = (n: number) => `${n} locked note${n === 1 ? "" : "s"}`;

/**
 * The reset form: which locked notes go, then type "delete". Returned as body and footer so it can sit in its own
 * dialog or as the second tab of Forgot passphrase. Locked notes only exist in the Personal space, so that is the
 * list it shows, whichever space is open. `active` turns the fetch on only while it is visible.
 */
export function useResetForm({ active, onDone }: { active: boolean; onDone: () => void }): {
  body: ReactNode;
  footer: (cancel: ReactNode) => ReactNode;
  /** True while the reset is being sent: the dialog around it mustn't close. */
  pending: boolean;
} {
  const { workspaces } = useWorkspace();
  const personal = workspaces.find((w) => w.kind === "personal");
  const notes = useNotes(active ? personal?.id : undefined, { sort: "updated" });
  const locked = (notes.data ?? []).filter((n) => n.locked);
  const reset = useResetVault();
  const { lockAll } = useNoteLock();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!active) {
      setTyped("");
      setError("");
    }
  }, [active]);

  const confirmed = typed.trim().toLowerCase() === "delete";
  // The list API returns at most 500 notes; past that a count could be short, so don't give a number.
  const complete = !!notes.data && notes.data.length < 500;
  const count = complete ? plural(locked.length) : "your locked notes";

  async function run() {
    if (!confirmed || reset.isPending) return;
    setError("");
    try {
      await reset.mutateAsync();
      await lockAll("manual"); // no key for the old vault stays in memory
      clearWrongTries();
      toast(`Deleted ${count}. Locked notes are off.`);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't reset. Try again.");
    }
  }

  const body = (
    <form
      id="ln-reset"
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <Warn tone="danger">
        <span>
          <b className="font-medium">This deletes {count} for good.</b> Nobody, including Gawi, can bring them back.
          Your other notes are not touched. You can set up locked notes again afterwards with a new passphrase.
        </span>
      </Warn>
      {complete && locked.length > 0 && (
        <ul className="mt-3 grid max-h-44 gap-1 overflow-y-auto rounded-lg border p-2 text-sm">
          {locked.map((n) => (
            <li key={n.id} className="flex items-center gap-2 px-1 py-1">
              <PixelLock size="sm" />
              <span className="truncate">{n.title || "Untitled"}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 grid gap-1.5">
        <Label htmlFor="ln-reset-confirm">
          <span>
            Type <b>delete</b> to confirm
          </span>
        </Label>
        <Input
          id="ln-reset-confirm"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="h-11 text-base md:text-base"
        />
        <FieldMessage>{error}</FieldMessage>
      </div>
    </form>
  );

  const footer = (cancel: ReactNode) => (
    <>
      {cancel}
      <Button type="submit" form="ln-reset" variant="danger" className={btn} disabled={!confirmed || reset.isPending}>
        {reset.isPending ? "Deleting…" : "Delete locked notes"}
      </Button>
    </>
  );

  return { body, footer, pending: reset.isPending };
}

/** Forgot both the passphrase and the recovery phrase: delete every locked note and turn locked notes off. */
export function ResetLockedNotes({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const form = useResetForm({ active: open, onDone: () => onOpenChange(false) });
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(o) => {
        if (!o && form.pending) return; // the reset is being sent: wait for its answer
        onOpenChange(o);
      }}
      title="Reset locked notes"
      footer={form.footer(
        <Button variant="outline" className={btn} onClick={() => onOpenChange(false)} disabled={form.pending}>
          Cancel
        </Button>,
      )}
    >
      {form.body}
    </ResponsiveDialog>
  );
}
