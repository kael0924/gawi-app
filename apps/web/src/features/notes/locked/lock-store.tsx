"use client";
import {
  decryptDoc,
  encryptDoc,
  PasskeyFailedError,
  type Sealed,
  UnsupportedKdfError,
  unlockWithPassphrase,
  unlockWithRecovery,
  unwrapWithPrf,
  type VaultBlob,
  wasmAvailable,
} from "@gawi/notes-core";
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import type { JSONContent } from "@tiptap/react";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { api, type Me, type Preferences } from "@/lib/api";
import { DEFAULT_PREFERENCES } from "@/lib/preferences";
import { FLUSH_CAP_MS, LOCK_CHANNEL, type LockMessage, setSignOutLock, settleWithin } from "./lock-channel";
import { getPrfOutput, PasskeyCancelledError, rememberCredentialId } from "./passkey";
import { fetchVault, markPasskeyUsed, toVaultBlob, usablePasskeys, VAULT_KEY, type Vault } from "./vault-api";

export { LOCK_CHANNEL, type LockMessage } from "./lock-channel";

export type LockReason = "manual" | "idle" | "blur" | "signout" | "other-tab";
export type TiptapDoc = JSONContent;

/** Decrypted note docs live in the query cache under this prefix, and only while unlocked. */
export const NOTE_PLAIN_KEY = ["note-plain"] as const;

/**
 * Diary's page caches ("Lock Diary too"), dropped with the note text on every lock. Prefixes: the full keys add the
 * workspace and the day, month, search or date (diary-otd: the "On this day" panel beside Diary's editor).
 */
const DIARY_KEYS = [["diary-day"], ["diary-month"], ["diary-search"], ["diary-otd"]] as const;

/**
 * Drops every cached Diary entry: Diary's page caches and global search results (they hold diary snippets too).
 * Run on every lock, and when "Lock Diary too" goes on while notes are locked, so a hidden page keeps no entry text.
 */
export function dropDiaryCaches(qc: QueryClient) {
  for (const queryKey of DIARY_KEYS) qc.removeQueries({ queryKey });
  qc.removeQueries({ queryKey: ["search"] });
}

type NoteLock = {
  unlocked: boolean;
  lastReason: LockReason | null;
  /**
   * How the pending saves went before the last automatic lock (idle, blur, another tab, sign-out); null after a
   * manual lock (the lock bar reports that one) and after unlocking. The unlock card says when something was missed.
   */
  lastOutcome: LockOutcome | null;
  /** Throws WrongPassphraseError, or UnsupportedKdfError when this browser can't run the vault's KDF. */
  unlock(passphrase: string): Promise<void>;
  /** Throws WrongRecoveryPhraseError, or UnsupportedKdfError. */
  unlockWithRecovery(phrase: string): Promise<void>;
  /**
   * Asks for a fingerprint on one of this person's devices. Throws PasskeyCancelledError when the prompt was closed,
   * otherwise PasskeyFailedError for anything that went wrong with the device (one "didn't work" state). Never
   * counts as a wrong try.
   */
  unlockWithPasskey(): Promise<void>;
  /**
   * Runs flush hooks first, then clears the key and decrypted cache, and tells other tabs. Resolves "saved" when every
   * flush hook finished without throwing in time (a hook throws when it couldn't save what was pending), "kept-copy"
   * when the only misses were edits kept as a new note (KeptAsCopyError), otherwise "unsaved".
   */
  lockAll(reason: LockReason): Promise<LockOutcome>;
  /** The editor registers its pending-save flush (reject when something pending wasn't saved); returns unregister. */
  registerFlush(fn: () => Promise<void>): () => void;
  /** Resets the idle timer (Keep open button). */
  keepOpen(): void;
  seal(doc: unknown, noteId: string): Promise<Sealed>;
  open(sealed: Sealed, noteId: string, keyVersion: number): Promise<TiptapDoc>;
};

const NoteLockContext = createContext<NoteLock | null>(null);
/**
 * Milliseconds until auto-lock; null when locked or the mode is blur. Its own context because it changes every
 * second: only the countdowns read it, so the rest of the app doesn't re-render with each tick.
 */
const MsLeftContext = createContext<number | null>(null);

const IDLE_MS: Record<Exclude<Preferences["notesAutoLock"], "blur">, number> = {
  "1m": 60_000,
  "5m": 5 * 60_000,
  "15m": 15 * 60_000,
};
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "scroll"] as const;
const ACTIVITY_THROTTLE_MS = 1000;

export type LockOutcome = "saved" | "kept-copy" | "unsaved";

/**
 * A flush hook throws this when its edits couldn't go onto the note (it changed somewhere else) and were kept as a
 * new note instead. The lock then doesn't claim the changes were "saved first".
 */
export class KeptAsCopyError extends Error {
  constructor() {
    super("Changes were kept as a new note");
    this.name = "KeptAsCopyError";
  }
}

/** Thrown by seal/open when there is no key in memory (told apart from a failed decrypt). */
export class LockedError extends Error {
  constructor() {
    super("Locked notes are locked");
    this.name = "LockedError";
  }
}

function openChannel(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(LOCK_CHANNEL);
  } catch {
    return null;
  }
}

/**
 * Holds the notes key (non-extractable CryptoKey) in memory only: a ref, never storage. Mounted once inside the
 * QueryClientProvider. It renders nothing of its own.
 */
export function NoteLockProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const key = useRef<{ key: CryptoKey; userId: string; keyVersion: number } | null>(null);
  const flushes = useRef(new Set<() => Promise<void>>());
  const channel = useRef<BroadcastChannel | null>(null);
  // Bumped by every lock, so an unlock that finishes after a lock started is thrown away.
  const epoch = useRef(0);
  const lastActivity = useRef(0);

  const [unlocked, setUnlocked] = useState(false);
  const [lastReason, setLastReason] = useState<LockReason | null>(null);
  const [lastOutcome, setLastOutcome] = useState<LockOutcome | null>(null);
  const [deadline, setDeadlineState] = useState<number | null>(null);
  // Mirrors `deadline` so event handlers and seal/open can check expiry without waiting for a render or a tick.
  const deadlineRef = useRef<number | null>(null);
  const setDeadline = useCallback((d: number | null) => {
    deadlineRef.current = d;
    setDeadlineState(d);
  }, []);
  /** True once a timed auto-lock is due, even if the tick that would lock hasn't run (throttled tab, sleep). */
  const expired = useCallback(() => deadlineRef.current !== null && Date.now() >= deadlineRef.current, []);
  // Read from the clock only once unlocked (finishUnlock and the tick); Next refuses Date.now() during render.
  const [now, setNow] = useState(0);

  // The account (for the auto-lock mode) is read only while unlocked, so public pages never ask for it.
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/me"), enabled: unlocked });
  const mode = me.data?.preferences.notesAutoLock ?? DEFAULT_PREFERENCES.notesAutoLock;
  const idleMs = mode === "blur" ? null : IDLE_MS[mode];

  const runLock = useCallback(
    async (reason: LockReason) => {
      epoch.current++;
      // Clear the deadline first so the flushes below may still seal (an expired deadline refuses seal).
      setDeadline(null);
      // Save what's pending while the key is still here; a failing or hung flush never stops the lock.
      let outcome: LockOutcome = "unsaved";
      await settleWithin(
        Promise.allSettled([...flushes.current].map((fn) => Promise.resolve().then(fn))).then((results) => {
          const missed = results.filter((r) => r.status === "rejected");
          outcome =
            missed.length === 0
              ? "saved"
              : missed.every((r) => r.reason instanceof KeptAsCopyError)
                ? "kept-copy"
                : "unsaved";
        }),
        FLUSH_CAP_MS,
      );
      const wasUnlocked = key.current !== null;
      key.current = null;
      setUnlocked(false);
      setDeadline(null);
      qc.removeQueries({ queryKey: NOTE_PLAIN_KEY });
      // Global search results go too; they are fetched again when searched.
      dropDiaryCaches(qc);
      if (wasUnlocked || reason !== "other-tab") setLastReason(reason);
      // Nobody pressed Lock, so nothing else would say a save was missed: tell them here and on the unlock card.
      // Edits kept as a new note were already announced by the editor, so that one only gets the card line.
      if (reason === "manual") setLastOutcome(null);
      else if (wasUnlocked) {
        setLastOutcome(outcome);
        if (outcome === "unsaved") toast.error("Locked. Some changes couldn't be saved first.");
      }
      // Sign-out tells the other tabs itself (lib/sign-out.ts), once, even when this provider isn't mounted.
      if (reason !== "other-tab" && reason !== "signout") {
        try {
          channel.current?.postMessage({ type: "lock" } satisfies LockMessage);
        } catch {}
      }
      return outcome;
    },
    [qc, setDeadline],
  );

  const locking = useRef<Promise<LockOutcome> | null>(null);
  const lockAll = useCallback(
    (reason: LockReason) => {
      // One lock at a time: the idle tick and a click can both ask while flushes are still saving.
      locking.current ??= runLock(reason).finally(() => {
        locking.current = null;
      });
      return locking.current;
    },
    [runLock],
  );

  const finishUnlock = useCallback(
    async (
      unwrap: (vault: VaultBlob, ctx: { vault: Vault; userId: string }) => Promise<CryptoKey>,
      // Passphrase and recovery run the vault's KDF; fingerprint unlock doesn't, so it works without WebAssembly.
      { runsKdf = true }: { runsKdf?: boolean } = {},
    ) => {
      const started = epoch.current;
      const [vault, account] = await Promise.all([
        qc.fetchQuery({ queryKey: VAULT_KEY, queryFn: fetchVault, staleTime: 0 }),
        qc.ensureQueryData({ queryKey: ["me"], queryFn: () => api<Me>("/me") }),
      ]);
      if (!vault) throw new Error("Set up locked notes first.");
      const blob = toVaultBlob(vault);
      // hash-wasm throws its own error without WebAssembly; callers get one typed error instead.
      if (runsKdf && blob.kdf === "argon2id" && !wasmAvailable())
        throw new UnsupportedKdfError("This browser can't open these notes (WebAssembly is off)");
      const notesKey = await unwrap(blob, { vault, userId: account.user.id });
      if (epoch.current !== started) throw new LockedError(); // locked (here or in another tab) while unlocking
      key.current = { key: notesKey, userId: account.user.id, keyVersion: blob.keyVersion };
      setLastOutcome(null);
      lastActivity.current = Date.now();
      setNow(Date.now());
      setUnlocked(true);
    },
    [qc],
  );

  const unlock = useCallback(
    (passphrase: string) => finishUnlock((v) => unlockWithPassphrase(v, passphrase)),
    [finishUnlock],
  );
  const unlockRecovery = useCallback(
    (phrase: string) => finishUnlock((v) => unlockWithRecovery(v, phrase)),
    [finishUnlock],
  );

  const unlockPasskey = useCallback(async () => {
    // Filled in by the unwrap below; read only once finishUnlock has really unlocked (not after a lock raced it).
    const used: { id?: string; credentialId?: string } = {};
    await finishUnlock(
      async (_blob, { vault, userId }) => {
        try {
          const rows = usablePasskeys(vault);
          const { credentialId, prf } = await getPrfOutput(rows);
          const row = rows.find((r) => r.credentialId === credentialId);
          if (!row) throw new PasskeyFailedError();
          const notesKey = await unwrapWithPrf(row.wrappedByPasskey, prf, userId);
          used.id = row.id;
          used.credentialId = credentialId;
          return notesKey;
        } catch (e) {
          if (e instanceof PasskeyCancelledError || e instanceof PasskeyFailedError) throw e;
          // Unsupported device, a malformed stored row, a browser error: all the same "didn't work" to the person.
          throw new PasskeyFailedError();
        }
      },
      { runsKdf: false },
    );
    if (used.id && used.credentialId) {
      rememberCredentialId(used.credentialId);
      markPasskeyUsed(used.id, qc);
    }
  }, [finishUnlock, qc]);

  const registerFlush = useCallback((fn: () => Promise<void>) => {
    flushes.current.add(fn);
    return () => {
      flushes.current.delete(fn);
    };
  }, []);

  const keepOpen = useCallback(() => {
    if (!key.current || idleMs === null) return;
    if (expired()) {
      void lockAll("idle");
      return;
    }
    const t = Date.now();
    lastActivity.current = t;
    setNow(t);
    setDeadline(t + idleMs);
  }, [idleMs, expired, lockAll, setDeadline]);

  /** The key, unless there is none or its auto-lock is already due (then the lock starts and this throws). */
  const liveKey = useCallback(() => {
    const k = key.current;
    if (!k) throw new LockedError();
    if (expired()) {
      void lockAll("idle");
      throw new LockedError();
    }
    return k;
  }, [expired, lockAll]);

  const seal = useCallback(
    async (doc: unknown, noteId: string) => {
      const k = liveKey();
      return encryptDoc(k.key, doc, { userId: k.userId, noteId, keyVersion: k.keyVersion });
    },
    [liveKey],
  );

  const open = useCallback(
    async (sealed: Sealed, noteId: string, keyVersion: number) => {
      const k = liveKey();
      return (await decryptDoc(k.key, sealed, { userId: k.userId, noteId, keyVersion })) as TiptapDoc;
    },
    [liveKey],
  );

  // Sign-out (outside React) awaits this: flush pending saves, then lock, before the session ends.
  useEffect(() => {
    setSignOutLock(async () => {
      await lockAll("signout");
    });
    return () => setSignOutLock(null);
  }, [lockAll]);

  // Other tabs: a lock there locks here.
  useEffect(() => {
    const ch = openChannel();
    channel.current = ch;
    if (!ch) return;
    ch.onmessage = (e: MessageEvent<LockMessage>) => {
      if (e.data?.type !== "lock") return;
      epoch.current++; // an unlock still in flight here must not finish
      if (key.current) void lockAll("other-tab");
    };
    return () => {
      ch.close();
      channel.current = null;
    };
  }, [lockAll]);

  // Never leave the key behind when the provider goes away.
  useEffect(
    () => () => {
      epoch.current++;
      key.current = null;
    },
    [],
  );

  // Timed modes: (re)start the countdown when unlocking or when the mode changes.
  useEffect(() => {
    if (!unlocked || idleMs === null) {
      setDeadline(null);
      return;
    }
    const t = Date.now();
    lastActivity.current = t;
    setDeadline(t + idleMs);
  }, [unlocked, idleMs, setDeadline]);

  // Activity inside the app pushes the deadline back, at most once a second.
  useEffect(() => {
    if (!unlocked || idleMs === null) return;
    const onActivity = () => {
      // Coming back after the deadline (throttled timers, sleep): lock, never extend.
      if (expired()) {
        void lockAll("idle");
        return;
      }
      const t = Date.now();
      if (t - lastActivity.current < ACTIVITY_THROTTLE_MS) return;
      lastActivity.current = t;
      setDeadline(t + idleMs);
    };
    // Returning to the tab or window checks the deadline straight away, before any activity or tick.
    const onReturn = () => {
      if (document.visibilityState === "visible" && expired()) void lockAll("idle");
    };
    const opts = { capture: true, passive: true } as const;
    for (const ev of ACTIVITY_EVENTS) window.addEventListener(ev, onActivity, opts);
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    window.addEventListener("pageshow", onReturn);
    return () => {
      for (const ev of ACTIVITY_EVENTS) window.removeEventListener(ev, onActivity, opts);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("pageshow", onReturn);
    };
  }, [unlocked, idleMs, expired, lockAll, setDeadline]);

  // The countdown ticks once a second and locks when it runs out (also catches up after the tab sleeps).
  useEffect(() => {
    if (deadline === null) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t >= deadline) void lockAll("idle");
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [deadline, lockAll]);

  // Blur mode: leaving the tab locks.
  useEffect(() => {
    if (!unlocked || mode !== "blur") return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void lockAll("blur");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [unlocked, mode, lockAll]);

  const msLeft = unlocked && deadline !== null ? Math.max(0, deadline - now) : null;

  const value = useMemo<NoteLock>(
    () => ({
      unlocked,
      lastReason,
      lastOutcome,
      unlock,
      unlockWithRecovery: unlockRecovery,
      unlockWithPasskey: unlockPasskey,
      lockAll,
      registerFlush,
      keepOpen,
      seal,
      open,
    }),
    [
      unlocked,
      lastReason,
      lastOutcome,
      unlock,
      unlockRecovery,
      unlockPasskey,
      lockAll,
      registerFlush,
      keepOpen,
      seal,
      open,
    ],
  );

  return (
    <NoteLockContext.Provider value={value}>
      <MsLeftContext.Provider value={msLeft}>{children}</MsLeftContext.Provider>
    </NoteLockContext.Provider>
  );
}

/** Milliseconds until auto-lock, or null when locked or the mode is blur. Re-renders the caller every second. */
export function useLockCountdown(): number | null {
  return useContext(MsLeftContext);
}

export function useNoteLock(): NoteLock {
  const ctx = useContext(NoteLockContext);
  if (!ctx) throw new Error("useNoteLock must be used inside NoteLockProvider");
  return ctx;
}
