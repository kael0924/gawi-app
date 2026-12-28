import { generateMnemonic, mnemonicToEntropy } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { argon2id } from "hash-wasm";
import { base64ToBytes, bytesToBase64, utf8 } from "./encoding.ts";

export type KdfParams =
  { kdf: "argon2id"; m: number; t: number; p: number } | { kdf: "pbkdf2-sha256"; iterations: number };

export type VaultBlob = {
  kdf: "argon2id" | "pbkdf2-sha256";
  kdfParams: KdfParams;
  salt: string;
  wrappedByPassphrase: string;
  recoverySalt: string | null;
  wrappedByRecovery: string | null;
  keyVersion: number;
};

export type PasskeyBlob = { credentialId: string; prfSalt: string; wrappedByPasskey: string; keyVersion: number };

export type NoteAad = { userId: string; noteId: string; keyVersion: number };

export type Sealed = { cipher: string; iv: string };

export class WrongPassphraseError extends Error {
  constructor(message = "Wrong passphrase") {
    super(message);
    this.name = "WrongPassphraseError";
  }
}

export class WrongRecoveryPhraseError extends Error {
  constructor(message = "Wrong recovery phrase") {
    super(message);
    this.name = "WrongRecoveryPhraseError";
  }
}

export class PasskeyFailedError extends Error {
  constructor(message = "Fingerprint didn't work.") {
    super(message);
    this.name = "PasskeyFailedError";
  }
}

export class UnsupportedKdfError extends Error {
  constructor(message = "Unsupported key derivation function") {
    super(message);
    this.name = "UnsupportedKdfError";
  }
}

export const MIN_PASSPHRASE = 15;

const ARGON2ID_DEFAULTS = { kdf: "argon2id", m: 19456, t: 2, p: 1 } as const;
const PBKDF2_DEFAULTS = { kdf: "pbkdf2-sha256", iterations: 600_000 } as const;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_VERSION = 1;
const RECOVERY_INFO = "gawi-note-recovery-v1";
const PASSKEY_INFO = "gawi notes passkey v1";
// Local usage unions so consumers need no DOM lib.
type KekUsage = "wrapKey" | "unwrapKey";
type NotesKeyUsage = "encrypt" | "decrypt";
const KEK_USAGES: KekUsage[] = ["wrapKey", "unwrapKey"];
const NOTES_KEY_USAGES: NotesKeyUsage[] = ["encrypt", "decrypt"];

const subtle = () => globalThis.crypto.subtle;
const randomBytes = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));

export function normalizePassphrase(p: string): string {
  return p.normalize("NFC");
}

export function passphraseLongEnough(p: string): boolean {
  return [...normalizePassphrase(p)].length >= MIN_PASSPHRASE;
}

export function normalizeRecoveryPhrase(p: string): string {
  return p.trim().toLowerCase().split(/\s+/).join(" ");
}

export function wasmAvailable(): boolean {
  const wasm = (globalThis as { WebAssembly?: { instantiate?: unknown } }).WebAssembly;
  return typeof wasm === "object" && typeof wasm.instantiate === "function";
}

/**
 * A passphrase made of random words from the BIP39 English list (2048 words, 11 bits each; five words is 55 bits).
 * Uses the platform CSPRNG; 2048 is a power of two, so masking 11 bits picks every word equally often.
 */
export function suggestPassphrase(words = 5): string {
  const picks = globalThis.crypto.getRandomValues(new Uint16Array(words));
  return Array.from(picks, (n) => wordlist[n & 0x7ff]).join(" ");
}

// ---- key-encryption keys -------------------------------------------------

async function passphraseKek(kdfParams: KdfParams, salt: Uint8Array<ArrayBuffer>, passphrase: string) {
  const password = normalizePassphrase(passphrase);
  if (kdfParams.kdf === "argon2id") {
    const raw = await argon2id({
      password,
      salt,
      iterations: kdfParams.t,
      memorySize: kdfParams.m,
      parallelism: kdfParams.p,
      hashLength: 32,
      outputType: "binary",
    });
    const bytes = new Uint8Array(raw);
    try {
      return await subtle().importKey("raw", bytes, "AES-KW", false, KEK_USAGES);
    } finally {
      bytes.fill(0);
      raw.fill(0);
    }
  }
  if (kdfParams.kdf === "pbkdf2-sha256") {
    const base = await subtle().importKey("raw", utf8(password), "PBKDF2", false, ["deriveKey"]);
    return subtle().deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: kdfParams.iterations },
      base,
      { name: "AES-KW", length: 256 },
      false,
      KEK_USAGES,
    );
  }
  throw new UnsupportedKdfError();
}

async function recoveryKek(phrase: string, salt: Uint8Array<ArrayBuffer>) {
  let entropy: Uint8Array<ArrayBuffer>;
  try {
    entropy = mnemonicToEntropy(normalizeRecoveryPhrase(phrase), wordlist);
  } catch {
    throw new WrongRecoveryPhraseError();
  }
  try {
    const base = await subtle().importKey("raw", entropy, "HKDF", false, ["deriveKey"]);
    return await subtle().deriveKey(
      { name: "HKDF", hash: "SHA-256", salt, info: utf8(RECOVERY_INFO) },
      base,
      { name: "AES-KW", length: 256 },
      false,
      KEK_USAGES,
    );
  } finally {
    entropy.fill(0);
  }
}

async function passkeyKek(prfOutput: ArrayBuffer, userId: string) {
  const base = await subtle().importKey("raw", prfOutput, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: utf8(userId), info: utf8(PASSKEY_INFO) },
    base,
    { name: "AES-KW", length: 256 },
    false,
    KEK_USAGES,
  );
}

/** Default KDF params for new wraps; never derived from server-supplied vault data. */
function defaultKdfParams(kdf: "argon2id" | "pbkdf2-sha256"): KdfParams {
  return kdf === "argon2id" ? { ...ARGON2ID_DEFAULTS } : { ...PBKDF2_DEFAULTS };
}

/**
 * The vault comes from the server, so its KDF params are untrusted: accept only the exact known parameter sets.
 * Anything else (weaker, huge, non-integer, mismatched tag) could downgrade the passphrase KEK or hang the tab.
 */
function checkKdf(vault: VaultBlob): KdfParams {
  const { kdf, kdfParams } = vault;
  const params = kdfParams as Record<string, unknown> | null | undefined;
  if (kdf === "argon2id" && params?.kdf === "argon2id") {
    const { m, t, p } = ARGON2ID_DEFAULTS;
    if (params.m === m && params.t === t && params.p === p && Object.keys(params).length === 4) {
      return defaultKdfParams("argon2id");
    }
  }
  if (kdf === "pbkdf2-sha256" && params?.kdf === "pbkdf2-sha256") {
    if (params.iterations === PBKDF2_DEFAULTS.iterations && Object.keys(params).length === 2) {
      return defaultKdfParams("pbkdf2-sha256");
    }
  }
  throw new UnsupportedKdfError();
}

// ---- wrap / unwrap -------------------------------------------------------

async function wrap(notesKey: CryptoKey, kek: CryptoKey): Promise<string> {
  return bytesToBase64(new Uint8Array(await subtle().wrapKey("raw", notesKey, kek, "AES-KW")));
}

async function unwrap(wrapped: string, kek: CryptoKey, extractable: boolean, onWrong: () => Error): Promise<CryptoKey> {
  try {
    return await subtle().unwrapKey(
      "raw",
      base64ToBytes(wrapped),
      kek,
      "AES-KW",
      "AES-GCM",
      extractable,
      NOTES_KEY_USAGES,
    );
  } catch (err) {
    if (err instanceof Error && err.name === "OperationError") throw onWrong();
    throw err;
  }
}

async function unwrapWithPassphrase(vault: VaultBlob, passphrase: string, extractable: boolean) {
  const kek = await passphraseKek(checkKdf(vault), base64ToBytes(vault.salt), passphrase);
  return unwrap(vault.wrappedByPassphrase, kek, extractable, () => new WrongPassphraseError());
}

async function unwrapWithRecovery(vault: VaultBlob, phrase: string, extractable: boolean) {
  if (!vault.recoverySalt || !vault.wrappedByRecovery) throw new WrongRecoveryPhraseError();
  const kek = await recoveryKek(phrase, base64ToBytes(vault.recoverySalt));
  return unwrap(vault.wrappedByRecovery, kek, extractable, () => new WrongRecoveryPhraseError());
}

async function newRecovery(notesKey: CryptoKey) {
  const recoveryPhrase = generateMnemonic(wordlist, 128);
  const salt = randomBytes(SALT_BYTES);
  const wrappedByRecovery = await wrap(notesKey, await recoveryKek(recoveryPhrase, salt));
  return { recoveryPhrase, recoverySalt: bytesToBase64(salt), wrappedByRecovery };
}

// ---- vault lifecycle -----------------------------------------------------

export async function createVault(
  passphrase: string,
  opts: { recovery?: boolean; kdf?: "argon2id" | "pbkdf2-sha256" } = {},
): Promise<{ vault: VaultBlob; key: CryptoKey; recoveryPhrase: string | null }> {
  const kdf = opts.kdf ?? (wasmAvailable() ? "argon2id" : "pbkdf2-sha256");
  const kdfParams = defaultKdfParams(kdf);
  const salt = randomBytes(SALT_BYTES);

  // Short-lived extractable key: needed only to wrap, then replaced by a non-extractable copy.
  const extractableKey = await subtle().generateKey({ name: "AES-GCM", length: 256 }, true, NOTES_KEY_USAGES);
  const wrappedByPassphrase = await wrap(extractableKey, await passphraseKek(kdfParams, salt, passphrase));
  const recovery = opts.recovery === false ? null : await newRecovery(extractableKey);

  const raw = new Uint8Array(await subtle().exportKey("raw", extractableKey));
  let key: CryptoKey;
  try {
    key = await subtle().importKey("raw", raw, "AES-GCM", false, NOTES_KEY_USAGES);
  } finally {
    raw.fill(0);
  }

  const vault: VaultBlob = {
    kdf,
    kdfParams,
    salt: bytesToBase64(salt),
    wrappedByPassphrase,
    recoverySalt: recovery?.recoverySalt ?? null,
    wrappedByRecovery: recovery?.wrappedByRecovery ?? null,
    keyVersion: KEY_VERSION,
  };
  return { vault, key, recoveryPhrase: recovery?.recoveryPhrase ?? null };
}

export function unlockWithPassphrase(vault: VaultBlob, passphrase: string): Promise<CryptoKey> {
  return unwrapWithPassphrase(vault, passphrase, false);
}

/** The notes key as an extractable key, only so it can be wrapped for another unlock method; never keep it. */
export function extractableKeyFromPassphrase(vault: VaultBlob, passphrase: string): Promise<CryptoKey> {
  return unwrapWithPassphrase(vault, passphrase, true);
}

export async function wrapWithPrf(notesKey: CryptoKey, prfOutput: ArrayBuffer, userId: string): Promise<string> {
  return wrap(notesKey, await passkeyKek(prfOutput, userId));
}

export async function unwrapWithPrf(wrapped: string, prfOutput: ArrayBuffer, userId: string): Promise<CryptoKey> {
  return unwrap(wrapped, await passkeyKek(prfOutput, userId), false, () => new PasskeyFailedError());
}

export function unlockWithRecovery(vault: VaultBlob, phrase: string): Promise<CryptoKey> {
  return unwrapWithRecovery(vault, phrase, false);
}

export async function changePassphrase(
  vault: VaultBlob,
  proof: { passphrase: string } | { recoveryPhrase: string },
  next: string,
): Promise<VaultBlob> {
  const notesKey =
    "passphrase" in proof
      ? await unwrapWithPassphrase(vault, proof.passphrase, true)
      : await unwrapWithRecovery(vault, proof.recoveryPhrase, true);
  // Re-wrap with fresh local defaults, never the vault's (server-supplied) params.
  const kdf = wasmAvailable() ? "argon2id" : "pbkdf2-sha256";
  const kdfParams = defaultKdfParams(kdf);
  const salt = randomBytes(SALT_BYTES);
  const wrappedByPassphrase = await wrap(notesKey, await passphraseKek(kdfParams, salt, next));
  return { ...vault, kdf, kdfParams, salt: bytesToBase64(salt), wrappedByPassphrase };
}

export async function makeNewRecoveryPhrase(
  vault: VaultBlob,
  passphrase: string,
): Promise<{ vault: VaultBlob; recoveryPhrase: string }> {
  const notesKey = await unwrapWithPassphrase(vault, passphrase, true);
  const { recoveryPhrase, recoverySalt, wrappedByRecovery } = await newRecovery(notesKey);
  return { vault: { ...vault, recoverySalt, wrappedByRecovery }, recoveryPhrase };
}

// ---- per-note encryption -------------------------------------------------

function additionalData({ userId, noteId, keyVersion }: NoteAad) {
  return utf8(`gawi-note|v1|${userId}|${noteId}|${keyVersion}`);
}

export async function encryptDoc(key: CryptoKey, doc: unknown, aad: NoteAad): Promise<Sealed> {
  const iv = randomBytes(IV_BYTES);
  const cipher = await subtle().encrypt(
    { name: "AES-GCM", iv, additionalData: additionalData(aad), tagLength: 128 },
    key,
    utf8(JSON.stringify({ v: 1, doc })),
  );
  return { cipher: bytesToBase64(new Uint8Array(cipher)), iv: bytesToBase64(iv) };
}

export async function decryptDoc(
  key: CryptoKey,
  sealed: Sealed,
  aad: NoteAad,
): Promise<{ type: "doc"; content?: unknown[] }> {
  const plain = await subtle().decrypt(
    { name: "AES-GCM", iv: base64ToBytes(sealed.iv), additionalData: additionalData(aad), tagLength: 128 },
    key,
    base64ToBytes(sealed.cipher),
  );
  const payload = JSON.parse(new TextDecoder().decode(plain)) as { v?: unknown; doc?: unknown };
  if (payload.v !== 1) throw new Error(`Unsupported note payload version: ${String(payload.v)}`);
  return payload.doc as { type: "doc"; content?: unknown[] };
}
