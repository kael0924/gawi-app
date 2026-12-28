"use client";
// The "open" state of locked notes (design: locked-notes.html, list and editor): the green bar at the top of the
// notes list, the bar inside an open locked note with its countdown, and the 30-second warning with Keep open.
// These read the countdown, which ticks every second, so they stay small leaf components.
import { Lock } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { usePreferences } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import { useLockCountdown, useNoteLock } from "./lock-store";
import { PixelLock } from "./pixel-lock";

/** Auto-lock warning shows this long before the lock. */
const WARN_MS = 30_000;

export const mmss = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Lock every locked note now; pending saves are flushed first by the lock store. */
export function useLockNow() {
  const { lockAll } = useNoteLock();
  const [busy, setBusy] = useState(false);
  const lockNow = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const outcome = await lockAll("manual");
      // Only promise "saved first" when every pending save really landed. Edits kept as a new note already said so.
      if (outcome === "saved") toast("Locked. Your changes were saved first.");
      else if (outcome === "unsaved") toast.error("Locked. Some changes couldn't be saved first.");
    } finally {
      setBusy(false);
    }
  };
  return { lockNow, busy };
}

const barBtn =
  "h-11 bg-background px-2.5 text-[12.5px] text-foreground transition-transform active:scale-95 motion-reduce:transition-none sm:h-7";

/** Top of the notes list while locked notes are open (Personal only). */
export function OpenBar({ count }: { count: number }) {
  const msLeft = useLockCountdown();
  const { lockNow, busy } = useLockNow();
  return (
    <div
      className="flex items-center gap-2 rounded-lg bg-ok-bg px-2.5 py-1.5 font-medium text-[12.5px] text-ok motion-safe:animate-in motion-safe:fade-in"
      data-testid="locked-open-bar"
    >
      <PixelLock open />
      <span className="min-w-0 flex-1">
        {count > 0 ? `${count} locked note${count === 1 ? "" : "s"} open` : "Locked notes open"}
        {" · "}
        {msLeft === null ? (
          "locks when you leave the tab"
        ) : (
          <>
            locks in <span className="tabular-nums">{mmss(msLeft)}</span>
          </>
        )}
      </span>
      <Button variant="outline" size="sm" className={barBtn} onClick={() => void lockNow()} disabled={busy}>
        Lock now
      </Button>
    </div>
  );
}

/** Inside an open locked note: says it is open, counts down to the auto-lock, and offers Lock now. */
export function LockBar({ clipLeft }: { clipLeft: number }) {
  const msLeft = useLockCountdown();
  const mode = usePreferences().notesAutoLock;
  const { lockNow, busy } = useLockNow();
  return (
    <>
      <div
        className="mb-3.5 flex flex-wrap items-center gap-2 rounded-lg border bg-card px-2.5 py-2 text-[12.5px] text-muted-foreground"
        data-testid="locked-note-bar"
      >
        <PixelLock open />
        <span className="min-w-[180px] flex-1">
          Locked note, open on this device.{" "}
          {msLeft === null || mode === "blur" ? (
            "Locks when you leave the tab."
          ) : (
            <>
              Locks in <b className="font-medium text-foreground tabular-nums">{mmss(msLeft)}</b>.
            </>
          )}
          {clipLeft > 0 && (
            <>
              {" "}
              Clipboard clears in <b className="font-medium text-foreground tabular-nums">{clipLeft}</b>s.
            </>
          )}
        </span>
        <Button variant="outline" size="sm" className={barBtn} onClick={() => void lockNow()} disabled={busy}>
          <Lock className="size-3.5" aria-hidden />
          Lock now
        </Button>
      </div>
      <LockWarning />
    </>
  );
}

/** Thirty seconds before the auto-lock: Keep open or Lock now, floating at the bottom of the screen. */
function LockWarning() {
  const msLeft = useLockCountdown();
  const { keepOpen } = useNoteLock();
  const { lockNow, busy } = useLockNow();
  if (msLeft === null || msLeft > WARN_MS || msLeft <= 0) return null;
  return (
    <div
      className={cn(
        "-translate-x-1/2 fixed bottom-4 left-1/2 z-50 flex w-[calc(100%-24px)] max-w-sm items-center gap-2.5 rounded-lg bg-foreground py-2 pr-2 pl-3 text-[13px] text-background shadow-lg sm:w-auto sm:max-w-none",
        "motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:animate-in",
      )}
      data-testid="lock-warning"
    >
      <PixelLock open />
      {/* Announced once; the ticking number is hidden from screen readers so it isn't read every second. */}
      <span role="status" className="sr-only">
        Locked notes lock in 30 seconds.
      </span>
      <span className="flex-1 whitespace-nowrap" aria-hidden>
        Locking in <b className="font-medium tabular-nums">{mmss(msLeft)}</b>
      </span>
      <Button
        size="sm"
        variant="outline"
        className="h-11 border-background bg-background text-foreground hover:bg-background/90 sm:h-7"
        onClick={() => {
          keepOpen();
          toast("Kept open");
        }}
      >
        Keep open
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="h-11 border-background bg-background text-foreground hover:bg-background/90 sm:h-7"
        onClick={() => void lockNow()}
        disabled={busy}
      >
        Lock now
      </Button>
    </div>
  );
}
