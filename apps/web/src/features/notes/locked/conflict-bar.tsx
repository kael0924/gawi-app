"use client";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * A locked note was saved somewhere else since this device last saved it. Encrypted text can't be merged, so the
 * person picks one: load the newer version (the default) or keep what is on this screen. Saving pauses until then.
 */
export function ConflictBar({
  busy,
  onLoadNewer,
  onKeepMine,
}: {
  busy?: boolean;
  onLoadNewer: () => void;
  onKeepMine: () => void;
}) {
  return (
    <div
      role="alert"
      className="mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-warn-bg px-3 py-2.5 text-[13px] text-warn"
      data-testid="note-conflict"
    >
      <TriangleAlert className="size-4 shrink-0" aria-hidden />
      <span className="min-w-[180px] flex-1">
        <b className="font-medium">This note changed somewhere else</b>
        <span className="block text-[12.5px] opacity-90">
          Loading the newer version replaces what you typed here since the last save.
        </span>
      </span>
      <span className="flex gap-2">
        <Button size="sm" className="h-11 sm:h-8" onClick={onLoadNewer} disabled={busy}>
          Load the newer version
        </Button>
        <Button size="sm" variant="outline" className="h-11 bg-background sm:h-8" onClick={onKeepMine} disabled={busy}>
          Keep mine
        </Button>
      </span>
    </div>
  );
}
