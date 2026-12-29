"use client";
import {
  base64ToBytes,
  base64urlToBytes,
  bytesToBase64,
  bytesToBase64url,
  extractableKeyFromPassphrase,
  type PasskeyBlob,
  PasskeyFailedError,
  utf8,
  type VaultBlob,
  wrapWithPrf,
} from "@gawi/notes-core";

// The browser talks to the authenticator; the server only stores what it hands back. The PRF secret never leaves
// this tab: it wraps (and later unwraps) the notes key, so a stored row is useless without the fingerprint.

const REMEMBERED_KEY = "gawi.passkey.credential";
const TIMEOUT_MS = 60_000;
const TRANSPORTS = ["usb", "nfc", "ble", "internal", "hybrid", "smart-card"] as const;
export type PasskeyTransport = (typeof TRANSPORTS)[number];

/** A stored device the browser can ask for. transports are hints for the browser (USB key, phone nearby, …). */
export type PasskeyTarget = PasskeyBlob & { transports?: readonly string[] };

export type EnrolledPasskey = {
  credentialId: string;
  prfSalt: string;
  wrappedByPasskey: string;
  keyVersion: number;
  transports: PasskeyTransport[];
  name: string;
};

/** The person closed the fingerprint prompt or it timed out. Not a failure: say nothing, offer it again. */
export class PasskeyCancelledError extends Error {
  constructor(message = "Fingerprint cancelled") {
    super(message);
    this.name = "PasskeyCancelledError";
  }
}

/** The authenticator can't give the secret that unlocks notes (no PRF support). */
export class PasskeyUnsupportedError extends Error {
  constructor(message = "This device can't unlock with a fingerprint.") {
    super(message);
    this.name = "PasskeyUnsupportedError";
  }
}

/**
 * Whether to offer fingerprint unlock here. True when the browser has WebAuthn and doesn't say PRF is missing;
 * most browsers can't tell ahead of time, so unknown counts as yes (enrolling finds out for sure).
 * Never inside the Gawi Mac app (its preload sets window.gawiDesktop): it shows the passphrase only until Touch ID
 * has been tested in Electron.
 */
export async function prfSupported(): Promise<boolean> {
  if (typeof window === "undefined" || typeof window.PublicKeyCredential === "undefined") return false;
  if ((window as { gawiDesktop?: unknown }).gawiDesktop) return false;
  const pkc = window.PublicKeyCredential as typeof PublicKeyCredential & {
    getClientCapabilities?: () => Promise<Record<string, boolean | undefined>>;
  };
  try {
    const caps = await pkc.getClientCapabilities?.();
    return caps?.["extension:prf"] !== false;
  } catch {
    return true;
  }
}

/** Adding a device that is already added (the browser matched it against excludeCredentials). */
export class PasskeyAlreadyAddedError extends Error {
  constructor(message = "This device is already added.") {
    super(message);
    this.name = "PasskeyAlreadyAddedError";
  }
}

/**
 * Cancels become PasskeyCancelledError; on create, InvalidStateError (already registered) becomes
 * PasskeyAlreadyAddedError. Every other error is passed on as is.
 */
async function ask<T>(run: () => Promise<T>, op: "get" | "create" = "get"): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "AbortError"))
      throw new PasskeyCancelledError();
    if (op === "create" && e instanceof DOMException && e.name === "InvalidStateError")
      throw new PasskeyAlreadyAddedError();
    throw e;
  }
}

function toArrayBuffer(src: BufferSource): ArrayBuffer {
  if (src instanceof ArrayBuffer) return src;
  return new Uint8Array(src.buffer, src.byteOffset, src.byteLength).slice().buffer;
}

function challenge(): Uint8Array<ArrayBuffer> {
  // The server never checks assertions, so the challenge only has to be fresh.
  return crypto.getRandomValues(new Uint8Array(32));
}

function descriptor(credentialId: string, transports?: readonly string[]): PublicKeyCredentialDescriptor {
  return {
    type: "public-key",
    id: base64urlToBytes(credentialId),
    ...(transports?.length ? { transports: transports as AuthenticatorTransport[] } : {}),
  };
}

/**
 * Asks for a fingerprint on one of these devices and returns its PRF secret. Each row is evaluated with its own
 * salt; the device that answered is picked by its credential id. Throws PasskeyCancelledError on cancel and
 * PasskeyUnsupportedError when the authenticator gave no secret.
 */
export async function getPrfOutput(passkeys: PasskeyTarget[]): Promise<{ credentialId: string; prf: ArrayBuffer }> {
  if (passkeys.length === 0) throw new PasskeyUnsupportedError();
  const remembered = rememberedCredentialId();
  // The device used last time goes first, so browsers that try them in order find it sooner.
  const ordered = [...passkeys].sort(
    (a, b) => Number(b.credentialId === remembered) - Number(a.credentialId === remembered),
  );
  const cred = await ask(() =>
    navigator.credentials.get({
      publicKey: {
        challenge: challenge(),
        allowCredentials: ordered.map((p) => descriptor(p.credentialId, p.transports)),
        userVerification: "required",
        timeout: TIMEOUT_MS,
        extensions: {
          prf: {
            evalByCredential: Object.fromEntries(
              ordered.map((p) => [p.credentialId, { first: base64ToBytes(p.prfSalt) }]),
            ),
          },
        },
      },
    }),
  );
  if (!(cred instanceof PublicKeyCredential)) throw new PasskeyFailedError();
  const credentialId = bytesToBase64url(new Uint8Array(cred.rawId));
  if (!passkeys.some((p) => p.credentialId === credentialId)) throw new PasskeyFailedError();
  const first = cred.getClientExtensionResults().prf?.results?.first;
  if (!first) throw new PasskeyUnsupportedError();
  return { credentialId, prf: toArrayBuffer(first) };
}

/**
 * Adds this device: checks the passphrase first (throws WrongPassphraseError before any prompt), creates a
 * passkey with a fresh PRF salt, and wraps the notes key with its secret. `existing` keeps the same authenticator
 * from being added twice. The result is the body for POST /api/me/note-vault/passkeys.
 */
export async function enrolPasskey(args: {
  vault: VaultBlob;
  passphrase: string;
  userId: string;
  userName: string;
  existing?: { credentialId: string; transports?: readonly string[] }[];
}): Promise<EnrolledPasskey> {
  const notesKey = await extractableKeyFromPassphrase(args.vault, args.passphrase);
  const saltBytes = crypto.getRandomValues(new Uint8Array(32));

  const cred = await ask(
    () =>
      navigator.credentials.create({
        publicKey: {
          rp: { name: "Gawi" },
          user: { id: utf8(args.userId), name: args.userName, displayName: args.userName },
          challenge: challenge(),
          pubKeyCredParams: [
            { type: "public-key", alg: -7 },
            { type: "public-key", alg: -257 },
          ],
          authenticatorSelection: { userVerification: "required", residentKey: "preferred" },
          excludeCredentials: (args.existing ?? []).map((p) => descriptor(p.credentialId, p.transports)),
          timeout: TIMEOUT_MS,
          extensions: { prf: { eval: { first: saltBytes } } },
        },
      }),
    "create",
  );
  if (!(cred instanceof PublicKeyCredential)) throw new PasskeyUnsupportedError();
  const prfResult = cred.getClientExtensionResults().prf;
  if (prfResult?.enabled !== true) throw new PasskeyUnsupportedError();

  const credentialId = bytesToBase64url(new Uint8Array(cred.rawId));
  const prfSalt = bytesToBase64(saltBytes);
  const attestation = cred.response as AuthenticatorAttestationResponse;
  const transports = (attestation.getTransports?.() ?? []).filter((t): t is PasskeyTransport =>
    (TRANSPORTS as readonly string[]).includes(t),
  );

  // Some authenticators only give the secret on a sign-in, not at creation: ask once more with the new passkey.
  const prf = prfResult.results?.first
    ? toArrayBuffer(prfResult.results.first)
    : (
        await getPrfOutput([
          { credentialId, prfSalt, wrappedByPasskey: "", keyVersion: args.vault.keyVersion, transports },
        ])
      ).prf;

  return {
    credentialId,
    prfSalt,
    wrappedByPasskey: await wrapWithPrf(notesKey, prf, args.userId),
    keyVersion: args.vault.keyVersion,
    transports,
    name: deviceName(),
  };
}

/** A default name for this device, like "This Mac (Chrome)" or "This phone (Safari)". */
export function deviceName(): string {
  if (typeof navigator === "undefined") return "This device";
  const ua = navigator.userAgent;
  const device = /iPhone|iPod/.test(ua)
    ? "This phone"
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
      ? "This iPad"
      : /Android/.test(ua)
        ? /Mobile/.test(ua)
          ? "This phone"
          : "This tablet"
        : /Macintosh|Mac OS X/.test(ua)
          ? "This Mac"
          : /Windows/.test(ua)
            ? "This PC"
            : /CrOS/.test(ua)
              ? "This Chromebook"
              : "This computer";
  const browser = /Edg(e|A|iOS)?\//.test(ua)
    ? "Edge"
    : /Firefox\/|FxiOS\//.test(ua)
      ? "Firefox"
      : /OPR\//.test(ua)
        ? "Opera"
        : /Chrome\/|CriOS\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : null;
  return browser ? `${device} (${browser})` : device;
}

/** The credential id of the device that last unlocked here, or null. Only an id: nothing secret. */
export function rememberedCredentialId(): string | null {
  try {
    return localStorage.getItem(REMEMBERED_KEY);
  } catch {
    return null;
  }
}

export function rememberCredentialId(id: string | null): void {
  try {
    if (id === null) localStorage.removeItem(REMEMBERED_KEY);
    else localStorage.setItem(REMEMBERED_KEY, id);
  } catch {}
}
