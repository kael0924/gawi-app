import {
  NOTE_CIPHER_MAX,
  noteInput,
  noteUnlock,
  noteUpdate,
  preferencesInput,
  vaultInput,
  vaultPatch,
} from "@gawi/validation";
import { describe, expect, it } from "vitest";

const iv = "A".repeat(16);
const now = () => new Date().toISOString();
const doc = { type: "doc" as const, content: [] };
const b64 = (n: number) => "A".repeat(n);
const vault = {
  kdf: "argon2id" as const,
  kdfParams: { kdf: "argon2id" as const, m: 65536, t: 3, p: 1 },
  salt: b64(24),
  wrappedByPassphrase: b64(80),
  recoverySalt: null,
  wrappedByRecovery: null,
  keyVersion: 1,
};

describe("locked notes validation", () => {
  it("rejects cipher over the limit with a readable message", () => {
    expect(NOTE_CIPHER_MAX).toBe(450_000);
    const r = noteUpdate.safeParse({ cipher: "A".repeat(450_004), iv, expectedUpdatedAt: now() });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]!.message).toBe("This locked note is too long to save. Split it into two notes.");
  });

  it("locked create needs id, cipher, iv, keyVersion", () => {
    const full = { locked: true as const, id: crypto.randomUUID(), cipher: "AAAA", iv, keyVersion: 1 };
    expect(noteInput.safeParse(full).success).toBe(true);
    for (const k of ["id", "cipher", "iv", "keyVersion"] as const) {
      const { [k]: _omit, ...rest } = full;
      expect(noteInput.safeParse(rest).success).toBe(false);
    }
    expect(noteInput.safeParse({ ...full, content: doc }).success).toBe(false);
    expect(noteInput.safeParse({ ...full, templateId: "meeting" }).success).toBe(false);
  });

  it("cipher update needs iv and expectedUpdatedAt", () => {
    expect(noteUpdate.safeParse({ cipher: "AAAA", iv, expectedUpdatedAt: now() }).success).toBe(true);
    expect(noteUpdate.safeParse({ cipher: "AAAA", iv }).success).toBe(false);
    expect(noteUpdate.safeParse({ cipher: "AAAA", expectedUpdatedAt: now() }).success).toBe(false);
    expect(noteUpdate.safeParse({ iv, expectedUpdatedAt: now() }).success).toBe(false);
  });

  it("content and cipher together are rejected", () => {
    expect(noteUpdate.safeParse({ content: doc, cipher: "AAAA", iv, expectedUpdatedAt: now() }).success).toBe(false);
  });

  it("iv must be base64 of 12 bytes", () => {
    expect(noteUpdate.safeParse({ cipher: "AAAA", iv: "AAAA", expectedUpdatedAt: now() }).success).toBe(false);
    expect(noteUpdate.safeParse({ cipher: "AA!A", iv, expectedUpdatedAt: now() }).success).toBe(false);
  });

  it("plain updates still work", () => {
    expect(noteUpdate.safeParse({ title: "x", content: doc }).success).toBe(true);
  });

  it("noteUnlock takes a doc", () => {
    expect(noteUnlock.safeParse({ content: doc }).success).toBe(true);
    expect(noteUnlock.safeParse({}).success).toBe(false);
  });

  it("notesAutoLock accepts only 1m 5m 15m blur", () => {
    for (const v of ["1m", "5m", "15m", "blur"])
      expect(preferencesInput.safeParse({ notesAutoLock: v }).success).toBe(true);
    for (const v of ["never", "10m", ""]) expect(preferencesInput.safeParse({ notesAutoLock: v }).success).toBe(false);
  });

  it("vaultInput validates the blob shape", () => {
    expect(vaultInput.safeParse(vault).success).toBe(true);
    expect(
      vaultInput.safeParse({
        ...vault,
        kdf: "pbkdf2-sha256",
        kdfParams: { kdf: "pbkdf2-sha256", iterations: 600000 },
        recoverySalt: b64(24),
        wrappedByRecovery: b64(80),
      }).success,
    ).toBe(true);
    expect(vaultInput.safeParse({ ...vault, kdf: "pbkdf2-sha256" }).success).toBe(false); // params mismatch
    expect(vaultInput.safeParse({ ...vault, salt: "not base64!" }).success).toBe(false);
    expect(vaultInput.safeParse({ ...vault, wrappedByPassphrase: b64(5000) }).success).toBe(false);
  });

  it("vaultPatch needs expectedUpdatedAt and allows partial fields", () => {
    expect(vaultPatch.safeParse({ wrappedByPassphrase: b64(80), expectedUpdatedAt: now() }).success).toBe(true);
    expect(vaultPatch.safeParse({ wrappedByPassphrase: b64(80) }).success).toBe(false);
  });
});
