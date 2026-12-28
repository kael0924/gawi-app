"use client";
import { Copy, Download, Printer, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { copyRecoveryWords, printRecoveryKit } from "./recovery-kit";

// Small pieces shared by the locked-notes set-up, forgot and reset screens.

/** 44px on phones, 40px from sm up. */
export const btn = "h-11 sm:h-10";

/** Step bars, "Step k of 4" (design: steps()). */
export function Steps({ at, of = 4 }: { at: number; of?: number }) {
  return (
    <div className="mb-4 flex gap-1" role="img" aria-label={`Step ${at} of ${of}`}>
      {Array.from({ length: of }, (_, i) => (
        <i
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed number of bars
          key={i}
          className={`block h-1 flex-1 rounded-full ${i < at ? "bg-foreground" : "bg-muted"}`}
        />
      ))}
    </div>
  );
}

export function Warn({ tone = "warn", children }: { tone?: "warn" | "danger"; children: ReactNode }) {
  return (
    <div
      className={
        tone === "danger"
          ? "mt-3 flex items-start gap-2.5 rounded-lg bg-danger-bg px-3 py-2.5 text-[13px] text-destructive-text"
          : "mt-3 flex items-start gap-2.5 rounded-lg bg-warn-bg px-3 py-2.5 text-[13px] text-warn"
      }
    >
      <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden />
      <div className="grid gap-2">{children}</div>
    </div>
  );
}

/** The 12 words, numbered, three across (two on a phone). */
export function RecoveryWords({ phrase }: { phrase: string }) {
  return (
    <ol className="my-1 grid grid-cols-2 gap-1.5 sm:grid-cols-3" aria-label="Recovery phrase">
      {phrase.split(" ").map((w, i) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: word order is the identity
          key={i}
          className="flex h-9 items-center gap-2 rounded-lg border bg-card px-2.5 font-mono text-[13px]"
        >
          <span className="w-4 text-[11.5px] text-muted-foreground tabular-nums">{i + 1}</span>
          {w}
        </li>
      ))}
    </ol>
  );
}

/** Download kit, Copy words and Print, for the set-up and (Task 10) new-phrase screens. */
export function RecoveryActions({ phrase }: { phrase: string }) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        className={btn}
        onClick={() => {
          printRecoveryKit(phrase);
          toast("Choose Save as PDF in the print window, then keep the file offline.");
        }}
      >
        <Download /> Download recovery kit (PDF)
      </Button>
      <Button
        type="button"
        variant="outline"
        className={btn}
        onClick={async () => {
          if (await copyRecoveryWords(phrase))
            toast("Copied the 12 words. Paste them somewhere safe, then clear your clipboard.");
          else toast.error("This browser didn't allow copying. Write the words down or download the kit.");
        }}
      >
        <Copy /> Copy words
      </Button>
      <Button type="button" variant="outline" className={btn} onClick={() => printRecoveryKit(phrase)}>
        <Printer /> Print
      </Button>
    </div>
  );
}

export function Point({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 text-muted-foreground [&_b]:font-medium [&_b]:text-foreground">
      <span className="mt-0.5 shrink-0 text-muted-foreground [&_svg]:size-4" aria-hidden>
        {icon}
      </span>
      <span>{children}</span>
    </div>
  );
}
