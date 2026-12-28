import type { Preferences } from "@/lib/api";

type AutoLock = Preferences["notesAutoLock"];

const SPAN: Record<Exclude<AutoLock, "blur">, string> = { "1m": "1 minute", "5m": "5 minutes", "15m": "15 minutes" };

/** "lock again after 5 minutes without activity" / "lock again when you leave the tab" (verb supplied by caller). */
export function relockPhrase(mode: AutoLock): string {
  return mode === "blur" ? "when you leave the tab" : `after ${SPAN[mode]} without activity`;
}

type Outcome = "saved" | "kept-copy" | "unsaved";

/** What happened to the last changes before an automatic lock. */
export function lockOutcomeLine(outcome: Outcome): string {
  return outcome === "saved"
    ? "Your last changes were encrypted and saved first."
    : outcome === "kept-copy"
      ? "Your last changes were kept as a new note, because this one changed somewhere else."
      : "Some changes couldn't be saved before locking.";
}

/** The note shown on the unlock card after an automatic lock. */
export function autoLockedMessage(mode: AutoLock, reason: "idle" | "blur", outcome: Outcome = "saved"): string {
  const first =
    reason === "blur" || mode === "blur"
      ? "Locked when you left the tab."
      : `Locked after ${SPAN[mode]} without activity.`;
  return `${first} ${lockOutcomeLine(outcome)}`;
}
