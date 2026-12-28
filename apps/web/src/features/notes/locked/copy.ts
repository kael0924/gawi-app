import type { Preferences } from "@/lib/api";

type AutoLock = Preferences["notesAutoLock"];

const SPAN: Record<Exclude<AutoLock, "blur">, string> = { "1m": "1 minute", "5m": "5 minutes", "15m": "15 minutes" };

/** "lock again after 5 minutes without activity" / "lock again when you leave the tab" (verb supplied by caller). */
export function relockPhrase(mode: AutoLock): string {
  return mode === "blur" ? "when you leave the tab" : `after ${SPAN[mode]} without activity`;
}

/** The note shown on the unlock card after an automatic lock. */
export function autoLockedMessage(mode: AutoLock, reason: "idle" | "blur"): string {
  const first =
    reason === "blur" || mode === "blur"
      ? "Locked when you left the tab."
      : `Locked after ${SPAN[mode]} without activity.`;
  return `${first} Your last changes were encrypted and saved first.`;
}
