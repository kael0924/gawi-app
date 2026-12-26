"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { num } from "@/lib/format";
import { type LevelUp, onLevelUp } from "@/lib/level-up";
import { cn } from "@/lib/utils";

/** What a level brings, if anything. Kept to what the app really gives (PLAN §7). */
const UNLOCKS: Record<number, string> = {
  8: "You earned your first rest day. It keeps your streak going if you miss a day.",
};

/**
 * The one moment the game layer takes the screen: reaching a new level. A 7 x 7 grid fills to the new level
 * (the Gawi mark's habit grid), with what it brings and how far the next one is. Confetti comes from the caller.
 */
export function LevelUpDialog() {
  const [shown, setShown] = useState<LevelUp | null>(null);
  useEffect(() => onLevelUp(setShown), []);
  const l = shown;
  return (
    <ResponsiveDialog
      open={!!l}
      onOpenChange={(o) => !o && setShown(null)}
      title={l ? `Level ${l.level}` : "Level up"}
      description={l ? `You've earned ${num(l.totalXp)} XP in total.` : undefined}
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" asChild onClick={() => setShown(null)}>
            <Link href="/progress">See progress</Link>
          </Button>
          <Button onClick={() => setShown(null)}>Keep going</Button>
        </div>
      }
    >
      {l && (
        <div className="grid justify-items-center gap-4 pt-2 pb-4">
          <LevelGrid level={l.level} />
          {UNLOCKS[l.level] && <p className="max-w-sm text-center text-sm">{UNLOCKS[l.level]}</p>}
          <p className="text-center text-muted-foreground text-sm">
            {num(Math.max(0, l.next))} XP to level {l.level + 1}.
          </p>
        </div>
      )}
    </ResponsiveDialog>
  );
}

/** One square per level reached (up to 49), filling row by row; the newest one pops in. */
function LevelGrid({ level }: { level: number }) {
  const filled = Math.min(level, 49);
  return (
    <div className="relative grid grid-cols-7 gap-1" aria-hidden>
      {Array.from({ length: 49 }, (_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed 7 x 7 grid
          key={i}
          className={cn(
            "size-4 rounded-[3px]",
            i === filled - 1 && "motion-safe:animate-[gi-pop_500ms_cubic-bezier(0.2,0.8,0.2,1)_250ms_both]",
          )}
          style={{ background: i < filled ? (i === filled - 1 ? "var(--xp)" : "var(--cell-2)") : "var(--cell-0)" }}
        />
      ))}
    </div>
  );
}
