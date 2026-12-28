/**
 * The small, dependency-free half of the lock store, safe to import anywhere (sign-out, every page) without pulling
 * in the crypto module.
 */

/** Tabs tell each other to lock on this channel (sign-out posts here too). */
export const LOCK_CHANNEL = "gawi-lock";
export type LockMessage = { type: "lock" };

/** A save that never settles must not keep the key in memory (or hold up sign-out): go on after this long. */
export const FLUSH_CAP_MS = 5000;

/** Resolves when `p` settles or after `ms`, whichever is first; never rejects. */
export async function settleWithin(p: Promise<unknown>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    p.then(
      () => undefined,
      () => undefined,
    ),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, ms);
    }),
  ]);
  clearTimeout(timer);
}

let signOutLock: (() => Promise<void>) | null = null;

/** NoteLockProvider registers its "flush pending saves, then lock" here; pass null to unregister. */
export function setSignOutLock(fn: (() => Promise<void>) | null) {
  signOutLock = fn;
}

/** Sign-out awaits this before ending the session, so a pending locked-note save lands first. Capped at 5 s. */
export async function lockBeforeSignOut(): Promise<void> {
  const fn = signOutLock;
  if (!fn) return;
  await settleWithin(Promise.resolve().then(fn), FLUSH_CAP_MS);
}
