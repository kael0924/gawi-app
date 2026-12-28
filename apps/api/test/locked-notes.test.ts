import { schema } from "@gawi/db";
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
import { req, setupApp, signUp, signUpWithWorkspace } from "./helpers.ts";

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

describe("note vault API", () => {
  const { app, db } = setupApp();
  const email = (n: string) => `${n}-${crypto.randomUUID()}@example.com`;
  const url = "/api/me/note-vault";

  it("vault routes need a session", async () => {
    for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
      const res = await req(app, method, url, {}, method === "GET" || method === "DELETE" ? undefined : vault);
      expect(res.status).toBe(401);
    }
  });

  it("GET is 404 before set-up", async () => {
    const u = await signUp(app, email("vault-404"));
    expect((await req(app, "GET", url, u.headers)).status).toBe(404);
  });

  it("POST then GET returns the wrapped blobs", async () => {
    const u = await signUp(app, email("vault-get"));
    const created = await req(app, "POST", url, u.headers, vault);
    expect(created.status).toBe(201);
    const res = await req(app, "GET", url, u.headers);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      kdf: "argon2id",
      kdfParams: vault.kdfParams,
      salt: vault.salt,
      wrappedByPassphrase: vault.wrappedByPassphrase,
      recoverySalt: null,
      wrappedByRecovery: null,
      keyVersion: 1,
      hasRecovery: false,
      recoveryCreatedAt: null,
    });
    expect(typeof body.updatedAt).toBe("string");
  });

  it("POST with recovery sets hasRecovery and recoveryCreatedAt", async () => {
    const u = await signUp(app, email("vault-rec"));
    await req(app, "POST", url, u.headers, { ...vault, recoverySalt: b64(24), wrappedByRecovery: b64(80) });
    const body = (await (await req(app, "GET", url, u.headers)).json()) as Record<string, unknown>;
    expect(body.hasRecovery).toBe(true);
    expect(typeof body.recoveryCreatedAt).toBe("string");
  });

  it("second POST is 409", async () => {
    const u = await signUp(app, email("vault-dup"));
    expect((await req(app, "POST", url, u.headers, vault)).status).toBe(201);
    expect((await req(app, "POST", url, u.headers, vault)).status).toBe(409);
  });

  it("PATCH with stale expectedUpdatedAt is 409", async () => {
    const u = await signUp(app, email("vault-stale"));
    await req(app, "POST", url, u.headers, vault);
    const cur = (await (await req(app, "GET", url, u.headers)).json()) as { updatedAt: string };
    const stale = new Date(new Date(cur.updatedAt).getTime() - 5000).toISOString();
    const res = await req(app, "PATCH", url, u.headers, { wrappedByPassphrase: b64(88), expectedUpdatedAt: stale });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { updatedAt: string }).updatedAt).toBe(cur.updatedAt);
  });

  it("PATCH on a missing vault is 404", async () => {
    const u = await signUp(app, email("vault-patch404"));
    const res = await req(app, "PATCH", url, u.headers, { wrappedByPassphrase: b64(88), expectedUpdatedAt: now() });
    expect(res.status).toBe(404);
  });

  it("PATCH new passphrase wrap keeps recovery fields", async () => {
    const u = await signUp(app, email("vault-patch"));
    await req(app, "POST", url, u.headers, { ...vault, recoverySalt: b64(24), wrappedByRecovery: b64(80) });
    const cur = (await (await req(app, "GET", url, u.headers)).json()) as { updatedAt: string };
    const res = await req(app, "PATCH", url, u.headers, {
      wrappedByPassphrase: b64(88),
      expectedUpdatedAt: cur.updatedAt,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.wrappedByPassphrase).toBe(b64(88));
    expect(body.recoverySalt).toBe(b64(24));
    expect(body.wrappedByRecovery).toBe(b64(80));
    expect(body.hasRecovery).toBe(true);
  });

  it("DELETE removes only my locked notes", async () => {
    const me = await signUpWithWorkspace(app, email("vault-del"));
    const other = await signUpWithWorkspace(app, email("vault-other"));
    await req(app, "POST", url, me.headers, vault);
    await req(app, "POST", url, other.headers, vault);
    const lockedRow = (u: { userId: string; personalId: string }) => ({
      workspaceId: u.personalId,
      createdBy: u.userId,
      locked: true,
      cipher: "AAAA",
      iv,
      keyVersion: 1,
    });
    const [mine] = await db.insert(schema.notes).values(lockedRow(me)).returning({ id: schema.notes.id });
    const [plain] = await db
      .insert(schema.notes)
      .values({ workspaceId: me.personalId, createdBy: me.userId, title: "plain" })
      .returning({ id: schema.notes.id });
    const [theirs] = await db.insert(schema.notes).values(lockedRow(other)).returning({ id: schema.notes.id });

    expect((await req(app, "DELETE", url, me.headers)).status).toBe(204);

    const ids = (await db.select({ id: schema.notes.id }).from(schema.notes)).map((r) => r.id);
    expect(ids).not.toContain(mine!.id);
    expect(ids).toContain(plain!.id);
    expect(ids).toContain(theirs!.id);
    expect((await req(app, "GET", url, me.headers)).status).toBe(404);
    expect((await req(app, "GET", url, other.headers)).status).toBe(200);
  });
});
