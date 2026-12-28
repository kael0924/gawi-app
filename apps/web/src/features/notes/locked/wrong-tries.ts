/**
 * Wrong-passphrase tries and the wait after them, kept in memory only (a reload clears it). Module level so the
 * count survives the unlock card remounting from one locked note to the next. The slow key derivation is the real
 * protection; this only slows guessing on a shared computer. After every 3rd wrong try: 30 s, then 1 min, then 5 min.
 */
const WAITS_MS = [30_000, 60_000, 300_000] as const;

let tries = 0;
let waitUntil = 0;

/** Counts a wrong passphrase. Returns the time the wait ends (0 when there is no wait). */
export function recordWrongTry(now = Date.now()): number {
  tries++;
  if (tries % 3 === 0) {
    const i = Math.min(tries / 3 - 1, WAITS_MS.length - 1);
    waitUntil = now + WAITS_MS[i]!;
  }
  return waitUntil > now ? waitUntil : 0;
}

export const wrongTries = () => tries;
export const waitEndsAt = () => (waitUntil > Date.now() ? waitUntil : 0);

/** After an unlock, a recovery or a reset. */
export function clearWrongTries() {
  tries = 0;
  waitUntil = 0;
}
