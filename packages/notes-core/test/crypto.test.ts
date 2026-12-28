import { generateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { describe, expect, it } from "vitest";
import {
  changePassphrase,
  createVault,
  decryptDoc,
  encryptDoc,
  extractableKeyFromPassphrase,
  MIN_PASSPHRASE,
  makeNewRecoveryPhrase,
  PasskeyFailedError,
  passphraseLongEnough,
  UnsupportedKdfError,
  unlockWithPassphrase,
  unlockWithRecovery,
  unwrapWithPrf,
  type VaultBlob,
  WrongPassphraseError,
  WrongRecoveryPhraseError,
  wrapWithPrf,
} from "../src/index.ts";

const PASS = "mango bridge quiet lantern";
const aad = { userId: "u1", noteId: "n1", keyVersion: 1 };
const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "PIN 4417" }] }] };
const pbkdf2 = { kdf: "pbkdf2-sha256" } as const;

/** Asserts a key opens a doc sealed by another key (i.e. they are the same notes key). */
async function expectSameKey(sealedBy: CryptoKey, opener: CryptoKey) {
  const sealed = await encryptDoc(sealedBy, doc, aad);
  expect(await decryptDoc(opener, sealed, aad)).toEqual(doc);
}

describe("notes-core crypto", () => {
  it("round-trips a doc", async () => {
    const { key, vault } = await createVault(PASS, pbkdf2);
    expect(vault.kdfParams).toEqual({ kdf: "pbkdf2-sha256", iterations: 600_000 });
    expect(key.extractable).toBe(false);
    expect(await decryptDoc(key, await encryptDoc(key, doc, aad), aad)).toEqual(doc);
  });

  it("wrong passphrase throws WrongPassphraseError", async () => {
    const { vault } = await createVault(PASS, pbkdf2);
    await expect(unlockWithPassphrase(vault, "mango bridge quiet lanterns")).rejects.toBeInstanceOf(
      WrongPassphraseError,
    );
  });

  it("unlocks with Argon2id defaults", async () => {
    const { vault, key } = await createVault(PASS);
    expect(vault.kdf).toBe("argon2id");
    expect(vault.kdfParams).toEqual({ kdf: "argon2id", m: 19456, t: 2, p: 1 });
    const unlocked = await unlockWithPassphrase(vault, PASS);
    expect(unlocked.extractable).toBe(false);
    await expectSameKey(key, unlocked);
  });

  it("recovery phrase opens the same key", async () => {
    const { vault, key, recoveryPhrase } = await createVault(PASS, pbkdf2);
    expect(recoveryPhrase?.split(" ")).toHaveLength(12);
    const recovered = await unlockWithRecovery(vault, recoveryPhrase!);
    expect(recovered.extractable).toBe(false);
    await expectSameKey(key, recovered);
  });

  it("accepts recovery phrase with messy spacing and case", async () => {
    const { vault, key, recoveryPhrase } = await createVault(PASS, pbkdf2);
    const words = recoveryPhrase!.split(" ");
    const messy = `  ${words[0]!.toUpperCase()} ${words.slice(1, 6).join("\n")}\t\t${words.slice(6).join("   ")}  `;
    await expectSameKey(key, await unlockWithRecovery(vault, messy));
  });

  it("wrong recovery phrase throws WrongRecoveryPhraseError", async () => {
    const { vault, recoveryPhrase } = await createVault(PASS, pbkdf2);
    let other = generateMnemonic(wordlist, 128);
    while (other === recoveryPhrase) other = generateMnemonic(wordlist, 128);
    await expect(unlockWithRecovery(vault, other)).rejects.toBeInstanceOf(WrongRecoveryPhraseError);
    // Not a valid BIP39 phrase (bad word / bad checksum) is the same error.
    await expect(unlockWithRecovery(vault, "not a real phrase at all")).rejects.toBeInstanceOf(
      WrongRecoveryPhraseError,
    );
    const words = recoveryPhrase!.split(" ");
    const swapped = [words[1], words[0], ...words.slice(2)].join(" ");
    if (swapped !== recoveryPhrase) {
      await expect(unlockWithRecovery(vault, swapped)).rejects.toBeInstanceOf(WrongRecoveryPhraseError);
    }
  });

  it("normalises passphrase to NFC and keeps spaces", async () => {
    const composed = "caf\u00e9 lantern bridge ok ";
    const decomposed = "cafe\u0301 lantern bridge ok ";
    expect(composed).not.toBe(decomposed);
    const { vault, key } = await createVault(composed, pbkdf2);
    await expectSameKey(key, await unlockWithPassphrase(vault, decomposed));
    await expect(unlockWithPassphrase(vault, "caf\u00e9 lantern bridge ok")).rejects.toBeInstanceOf(
      WrongPassphraseError,
    );
  });

  it("AAD mismatch fails to decrypt", async () => {
    const { key } = await createVault(PASS, pbkdf2);
    const sealed = await encryptDoc(key, doc, aad);
    await expect(decryptDoc(key, sealed, { ...aad, noteId: "n2" })).rejects.toThrow();
    await expect(decryptDoc(key, sealed, { ...aad, userId: "u2" })).rejects.toThrow();
    await expect(decryptDoc(key, sealed, { ...aad, keyVersion: 2 })).rejects.toThrow();
  });

  it("each save uses a new IV", async () => {
    const { key } = await createVault(PASS, pbkdf2);
    const a = await encryptDoc(key, doc, aad);
    const b = await encryptDoc(key, doc, aad);
    expect(a.iv).not.toBe(b.iv);
    expect(a.cipher).not.toBe(b.cipher);
    expect(atob(a.iv)).toHaveLength(12);
  });

  it("changePassphrase keeps notes readable", async () => {
    const { vault, key } = await createVault(PASS, pbkdf2);
    const sealed = await encryptDoc(key, doc, aad);
    const next = "orchid tunnel seven harbour";
    const changed = await changePassphrase(vault, { passphrase: PASS }, next);
    expect(changed.salt).not.toBe(vault.salt);
    expect(changed.wrappedByRecovery).toBe(vault.wrappedByRecovery);
    expect(changed.keyVersion).toBe(1);
    const newKey = await unlockWithPassphrase(changed, next);
    expect(newKey.extractable).toBe(false);
    expect(await decryptDoc(newKey, sealed, aad)).toEqual(doc);
    await expect(unlockWithPassphrase(changed, PASS)).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it("changePassphrase via recovery phrase works", async () => {
    const { vault, key, recoveryPhrase } = await createVault(PASS, pbkdf2);
    const sealed = await encryptDoc(key, doc, aad);
    const next = "forgot it so here is a new one";
    const changed = await changePassphrase(vault, { recoveryPhrase: recoveryPhrase! }, next);
    expect(await decryptDoc(await unlockWithPassphrase(changed, next), sealed, aad)).toEqual(doc);
    await expect(changePassphrase(vault, { passphrase: "not the passphrase!" }, next)).rejects.toBeInstanceOf(
      WrongPassphraseError,
    );
  });

  it("makeNewRecoveryPhrase invalidates the old phrase", async () => {
    const { vault, key, recoveryPhrase: oldPhrase } = await createVault(PASS, pbkdf2);
    const { vault: next, recoveryPhrase } = await makeNewRecoveryPhrase(vault, PASS);
    expect(recoveryPhrase).not.toBe(oldPhrase);
    expect(next.recoverySalt).not.toBe(vault.recoverySalt);
    expect(next.wrappedByPassphrase).toBe(vault.wrappedByPassphrase);
    await expectSameKey(key, await unlockWithRecovery(next, recoveryPhrase));
    await expect(unlockWithRecovery(next, oldPhrase!)).rejects.toBeInstanceOf(WrongRecoveryPhraseError);
  });

  it("vault without recovery has null recovery fields", async () => {
    const { vault, recoveryPhrase } = await createVault(PASS, { ...pbkdf2, recovery: false });
    expect(recoveryPhrase).toBeNull();
    expect(vault.recoverySalt).toBeNull();
    expect(vault.wrappedByRecovery).toBeNull();
    await expect(unlockWithRecovery(vault, generateMnemonic(wordlist, 128))).rejects.toBeInstanceOf(
      WrongRecoveryPhraseError,
    );
  });

  it("passphraseLongEnough counts 15 code points", () => {
    expect(MIN_PASSPHRASE).toBe(15);
    expect(passphraseLongEnough("a".repeat(14))).toBe(false);
    expect(passphraseLongEnough("a".repeat(15))).toBe(true);
    expect(passphraseLongEnough(`${"a".repeat(13)}\u{1F512}`)).toBe(false);
    expect(passphraseLongEnough(`${"a".repeat(14)}\u{1F512}`)).toBe(true);
    // Decomposed é becomes one code point after NFC.
    expect(passphraseLongEnough(`${"a".repeat(13)}e\u0301`)).toBe(false);
    expect(passphraseLongEnough("               ")).toBe(true);
  });

  it("unknown kdf throws UnsupportedKdfError", async () => {
    const { vault } = await createVault(PASS, pbkdf2);
    const bad = { ...vault, kdf: "scrypt", kdfParams: { kdf: "scrypt" } } as unknown as VaultBlob;
    await expect(unlockWithPassphrase(bad, PASS)).rejects.toBeInstanceOf(UnsupportedKdfError);
  });

  it("rejects tampered KDF params with UnsupportedKdfError", async () => {
    const { vault } = await createVault(PASS, pbkdf2);
    const tampered = (kdf: string, kdfParams: unknown) => ({ ...vault, kdf, kdfParams }) as unknown as VaultBlob;
    const hostile = [
      tampered("pbkdf2-sha256", { kdf: "pbkdf2-sha256", iterations: 1 }), // below floor
      tampered("pbkdf2-sha256", { kdf: "pbkdf2-sha256", iterations: 1e12 }), // absurd
      tampered("pbkdf2-sha256", { kdf: "pbkdf2-sha256", iterations: 600_000.5 }), // non-integer
      tampered("pbkdf2-sha256", { kdf: "pbkdf2-sha256", iterations: Number.NaN }),
      tampered("pbkdf2-sha256", { kdf: "pbkdf2-sha256", iterations: "600000" }),
      tampered("argon2id", { kdf: "argon2id", m: 8, t: 1, p: 1 }), // below floor
      tampered("argon2id", { kdf: "argon2id", m: 4_194_304, t: 1000, p: 1 }), // absurd
      tampered("argon2id", { kdf: "argon2id", m: 19456.5, t: 2, p: 1 }), // non-integer
      tampered("argon2id", { kdf: "pbkdf2-sha256", iterations: 600_000 }), // tag mismatch
      tampered("pbkdf2-sha256", { kdf: "argon2id", m: 19456, t: 2, p: 1 }), // tag mismatch
      tampered("pbkdf2-sha256", null),
    ];
    for (const bad of hostile) {
      await expect(unlockWithPassphrase(bad, PASS)).rejects.toBeInstanceOf(UnsupportedKdfError);
      await expect(changePassphrase(bad, { passphrase: PASS }, "orchid tunnel seven harbour")).rejects.toBeInstanceOf(
        UnsupportedKdfError,
      );
      await expect(makeNewRecoveryPhrase(bad, PASS)).rejects.toBeInstanceOf(UnsupportedKdfError);
    }
  });

  it("recovery-proof changePassphrase ignores server KDF params", async () => {
    const { vault, key, recoveryPhrase } = await createVault(PASS, pbkdf2);
    const downgraded = {
      ...vault,
      kdf: "pbkdf2-sha256",
      kdfParams: { kdf: "pbkdf2-sha256", iterations: 1 },
    } as VaultBlob;
    const next = "orchid tunnel seven harbour";
    const changed = await changePassphrase(downgraded, { recoveryPhrase: recoveryPhrase! }, next);
    expect(changed.kdf).toBe("argon2id");
    expect(changed.kdfParams).toEqual({ kdf: "argon2id", m: 19456, t: 2, p: 1 });
    await expectSameKey(key, await unlockWithPassphrase(changed, next));
  });

  describe("passkey PRF wrap", () => {
    const prfBytes = () => globalThis.crypto.getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer;

    it("prf wrap then unwrap opens the same notes", async () => {
      const { vault } = await createVault(PASS, pbkdf2);
      const k = await extractableKeyFromPassphrase(vault, PASS);
      const prf = prfBytes();
      const w = await wrapWithPrf(k, prf, "u1");
      const k2 = await unwrapWithPrf(w, prf, "u1");
      expect(k2.extractable).toBe(false);
      await expectSameKey(k, k2);
    });

    it("prf unwrap with other output fails", async () => {
      const { vault } = await createVault(PASS, pbkdf2);
      const w = await wrapWithPrf(await extractableKeyFromPassphrase(vault, PASS), prfBytes(), "u1");
      await expect(unwrapWithPrf(w, prfBytes(), "u1")).rejects.toBeInstanceOf(PasskeyFailedError);
    });

    it("prf unwrap for another user fails", async () => {
      const { vault } = await createVault(PASS, pbkdf2);
      const prf = prfBytes();
      const w = await wrapWithPrf(await extractableKeyFromPassphrase(vault, PASS), prf, "u1");
      await expect(unwrapWithPrf(w, prf, "u2")).rejects.toBeInstanceOf(PasskeyFailedError);
    });

    it("extractable key needs the right passphrase", async () => {
      const { vault } = await createVault(PASS, pbkdf2);
      await expect(extractableKeyFromPassphrase(vault, "not the right passphrase")).rejects.toBeInstanceOf(
        WrongPassphraseError,
      );
    });
  });
});
