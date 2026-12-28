"use client";
import { passphraseLongEnough } from "@gawi/notes-core";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Strength squares for a new passphrase, the same squares as the habit grid (design: locked-notes.html, meter()).
 * The rule that gates Continue is only the length (passphraseLongEnough); this meter is advice. zxcvbn is loaded
 * here, on demand, when the meter first mounts, and never anywhere else. If it fails to load the meter falls back
 * to length alone.
 */
type Check = (value: string) => number;

let loading: Promise<Check> | null = null;
function loadChecker(): Promise<Check> {
  loading ??= Promise.all([import("@zxcvbn-ts/core"), import("@zxcvbn-ts/language-en")])
    .then(([core, en]) => {
      const z = new core.ZxcvbnFactory({ translations: en.translations, dictionary: { ...en.dictionary } });
      return (value: string) => z.check(value).score;
    })
    .catch((e) => {
      loading = null; // try again next time the meter mounts
      throw e;
    });
  return loading;
}

const HINT = "At least 15 characters. A few unrelated words work well.";
const LABELS = ["", "Too short", "Too short", "Okay", "Strong", "Very strong"] as const;
const EASY = "Long enough, but easy to guess. Add an unrelated word.";
const FILL = ["", "var(--destructive)", "var(--warn)", "var(--cell-1)", "var(--cell-2)", "var(--cell-3)"];

/** 0 empty; 1–2 too short (or long but guessable); 3 okay; 4 strong; 5 very strong. */
function level(value: string, check: Check | null): { level: number; label: string } {
  if (!value) return { level: 0, label: HINT };
  if (!passphraseLongEnough(value)) return { level: [...value].length < 8 ? 1 : 2, label: "Too short" };
  if (check) {
    try {
      const score = check(value);
      if (score <= 1) return { level: 2, label: EASY };
      const l = score + 1; // 2 → 3, 3 → 4, 4 → 5
      return { level: l, label: LABELS[l]! };
    } catch {
      // Runs during render: never let the estimator take the dialog down. Fall through to length alone.
    }
  }
  // Until zxcvbn arrives (or if it can't): more words or more length reads as stronger.
  const words = value.trim().split(/\s+/).length;
  const l = words >= 4 || value.length >= 24 ? 5 : words >= 3 || value.length >= 18 ? 4 : 3;
  return { level: l, label: LABELS[l]! };
}

export function PassphraseMeter({ value, id }: { value: string; id?: string }) {
  const [check, setCheck] = useState<Check | null>(null);
  useEffect(() => {
    let live = true;
    loadChecker()
      .then((c) => live && setCheck(() => c))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const s = level(value, check);
  return (
    <div className="mt-1.5 flex items-center gap-2 text-[13px] text-muted-foreground">
      <span className="inline-flex gap-[3px]" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <i
            key={i}
            className="block size-3.5 rounded-[3px] bg-[var(--cell-0)] transition-colors duration-200"
            style={i <= s.level ? { backgroundColor: FILL[s.level] } : undefined}
          />
        ))}
      </span>
      <span id={id} aria-live="polite" className={cn(s.level > 0 && s.level < 3 && "text-foreground")}>
        {s.label}
      </span>
    </div>
  );
}
