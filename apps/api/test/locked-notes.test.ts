import { eq, schema } from "@gawi/db";
import {
  lockInput,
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

  it("noteUnlock takes a doc and expectedUpdatedAt", () => {
    expect(noteUnlock.safeParse({ content: doc, expectedUpdatedAt: now() }).success).toBe(true);
    expect(noteUnlock.safeParse({ content: doc }).success).toBe(false);
    expect(noteUnlock.safeParse({}).success).toBe(false);
  });

  it("lockInput needs expectedUpdatedAt", () => {
    const s = { cipher: "AAAA", iv, keyVersion: 1 };
    expect(lockInput.safeParse({ ...s, expectedUpdatedAt: now() }).success).toBe(true);
    expect(lockInput.safeParse(s).success).toBe(false);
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

  it("vaultPatch with nothing to change is rejected", () => {
    expect(vaultPatch.safeParse({ expectedUpdatedAt: now() }).success).toBe(false);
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

  it("empty PATCH is 400", async () => {
    const u = await signUp(app, email("vault-empty"));
    await req(app, "POST", url, u.headers, vault);
    const cur = (await (await req(app, "GET", url, u.headers)).json()) as { updatedAt: string };
    expect((await req(app, "PATCH", url, u.headers, { expectedUpdatedAt: cur.updatedAt })).status).toBe(400);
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

  it("DELETE leaves my locked note in a shared workspace and drops my files", async () => {
    const me = await signUpWithWorkspace(app, email("vault-del-shared"));
    await req(app, "POST", url, me.headers, vault);
    await db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, me.userId));
    const created = await req(app, "POST", "/api/auth/organization/create", me.headers, {
      name: "Home",
      slug: `vd-${crypto.randomUUID()}`,
    });
    const ws = ((await created.json()) as { id: string }).id;
    const locked = { createdBy: me.userId, locked: true, cipher: "AAAA", iv, keyVersion: 1 };
    const [shared] = await db
      .insert(schema.notes)
      .values({ ...locked, workspaceId: ws })
      .returning({ id: schema.notes.id });
    const [mine] = await db
      .insert(schema.notes)
      .values({ ...locked, workspaceId: me.personalId })
      .returning({ id: schema.notes.id });
    await db.insert(schema.files).values({
      workspaceId: me.personalId,
      createdBy: me.userId,
      purpose: "attachment",
      targetType: "note",
      targetId: mine!.id,
      pathname: `w/${me.personalId}/gone.png`,
      contentType: "image/png",
      size: 10,
      name: "gone.png",
    });

    expect((await req(app, "DELETE", url, me.headers)).status).toBe(204);

    const ids = (await db.select({ id: schema.notes.id }).from(schema.notes)).map((r) => r.id);
    expect(ids).toContain(shared!.id);
    expect(ids).not.toContain(mine!.id);
    const files = await db.select().from(schema.files).where(eq(schema.files.targetId, mine!.id));
    expect(files).toHaveLength(0);
  });
});

describe("locked notes in the notes API", () => {
  const { app, db } = setupApp();
  const email = (n: string) => `${n}-${crypto.randomUUID()}@example.com`;
  const cipher = "c2VhbGVkLWJvZHktYnl0ZXMtZm9yLXRlc3Rz";
  const sealed = { cipher, iv: "AAECAwQFBgcICQoL", keyVersion: 1 };
  const body = (text: string) => ({
    type: "doc" as const,
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });
  type U = Awaited<ReturnType<typeof signUpWithWorkspace>>;
  type NoteOut = {
    id: string;
    title: string;
    content: unknown;
    locked: boolean;
    cipher: string | null;
    iv: string | null;
    keyVersion: number | null;
    words: number;
    preview: string;
    pinned: boolean;
    updatedAt: string;
  };
  const notes = (u: U) => `/api/w/${u.personalId}/notes`;
  const withVault = async (n: string) => {
    const u = await signUpWithWorkspace(app, email(n));
    expect((await req(app, "POST", "/api/me/note-vault", u.headers, vault)).status).toBe(201);
    return u;
  };
  const plainNote = async (u: U, title = "Plans", text = "zanzibarword secret plans") => {
    const r = await req(app, "POST", notes(u), u.headers, { title, content: body(text) });
    expect(r.status).toBe(201);
    return (await r.json()) as NoteOut;
  };
  const lockedNote = async (u: U, title = "Diary") => {
    const n = await plainNote(u, title);
    const r = await req(app, "POST", `${notes(u)}/${n.id}/lock`, u.headers, {
      ...sealed,
      expectedUpdatedAt: n.updatedAt,
    });
    expect(r.status).toBe(200);
    return (await r.json()) as NoteOut;
  };
  const row = async (id: string) => (await db.select().from(schema.notes).where(eq(schema.notes.id, id)))[0]!;
  const errorOf = async (r: Response) => ((await r.json()) as { error: string }).error;

  it("lock clears content and bodyText and stores cipher", async () => {
    const u = await withVault("lk-clear");
    const n = await plainNote(u);
    const r = await req(app, "POST", `${notes(u)}/${n.id}/lock`, u.headers, {
      ...sealed,
      expectedUpdatedAt: n.updatedAt,
    });
    expect(r.status).toBe(200);
    const out = (await r.json()) as NoteOut;
    expect(out).toMatchObject({ locked: true, cipher, iv: sealed.iv, keyVersion: 1, words: 0, preview: "" });
    const dbRow = await row(n.id);
    expect(dbRow.content).toEqual({ type: "doc", content: [] });
    expect(dbRow.bodyText).toBe("");
    expect(dbRow.cipher).toBe(cipher);
    expect(dbRow.locked).toBe(true);
    const list = (await (await req(app, "GET", notes(u), u.headers)).json()) as NoteOut[];
    expect(list.find((x) => x.id === n.id)).toMatchObject({ locked: true, preview: "" });
  });

  it("failed lock leaves content untouched", async () => {
    const u = await withVault("lk-fail");
    const n = await plainNote(u);
    const r = await req(app, "POST", `${notes(u)}/${n.id}/lock`, u.headers, {
      ...sealed,
      iv: "bad",
      expectedUpdatedAt: n.updatedAt,
    });
    expect(r.status).toBe(400);
    const got = (await (await req(app, "GET", `${notes(u)}/${n.id}`, u.headers)).json()) as NoteOut;
    expect(got.content).toEqual(body("zanzibarword secret plans"));
    expect(got.locked).toBe(false);
    expect(got.cipher).toBeNull();
  });

  it("lock of an already locked note is 409", async () => {
    const u = await withVault("lk-twice");
    const n = await lockedNote(u);
    expect(
      (await req(app, "POST", `${notes(u)}/${n.id}/lock`, u.headers, { ...sealed, expectedUpdatedAt: n.updatedAt }))
        .status,
    ).toBe(409);
  });

  it("lock in a shared workspace is 403", async () => {
    const u = await withVault("lk-shared");
    await db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, u.userId));
    const created = await req(app, "POST", "/api/auth/organization/create", u.headers, {
      name: "Home",
      slug: `lk-${crypto.randomUUID()}`,
    });
    const ws = ((await created.json()) as { id: string }).id;
    const n = (await (
      await req(app, "POST", `/api/w/${ws}/notes`, u.headers, { title: "Shared", content: body("hi") })
    ).json()) as NoteOut;
    const lock = await req(app, "POST", `/api/w/${ws}/notes/${n.id}/lock`, u.headers, {
      ...sealed,
      expectedUpdatedAt: n.updatedAt,
    });
    expect(lock.status).toBe(403);
    const unlock = await req(app, "POST", `/api/w/${ws}/notes/${n.id}/unlock`, u.headers, {
      content: doc,
      expectedUpdatedAt: n.updatedAt,
    });
    expect(unlock.status).toBe(403);
    const create = await req(app, "POST", `/api/w/${ws}/notes`, u.headers, {
      locked: true,
      id: crypto.randomUUID(),
      ...sealed,
    });
    expect(create.status).toBe(403);
    expect(await errorOf(create)).toBe("This is only available in your personal workspace");
  });

  it("lock with attachments is 409", async () => {
    const u = await withVault("lk-files");
    const n = await plainNote(u);
    await db.insert(schema.files).values({
      workspaceId: u.personalId,
      createdBy: u.userId,
      purpose: "attachment",
      targetType: "note",
      targetId: n.id,
      pathname: `w/${u.personalId}/x.png`,
      contentType: "image/png",
      size: 10,
      name: "x.png",
    });
    const r = await req(app, "POST", `${notes(u)}/${n.id}/lock`, u.headers, {
      ...sealed,
      expectedUpdatedAt: n.updatedAt,
    });
    expect(r.status).toBe(409);
    expect(await errorOf(r)).toBe("Remove the photos and files first. Locked notes can't have them yet.");
    expect((await row(n.id)).locked).toBe(false);
  });

  it("another person can't lock or unlock my note (404)", async () => {
    const me = await withVault("lk-idor-me");
    const them = await withVault("lk-idor-them");
    const n = await plainNote(me);
    const l = await lockedNote(me, "Mine locked");
    for (const base of [notes(them), notes(me)]) {
      const lock = await req(app, "POST", `${base}/${n.id}/lock`, them.headers, {
        ...sealed,
        expectedUpdatedAt: n.updatedAt,
      });
      expect(lock.status).toBe(404);
      const unlock = await req(app, "POST", `${base}/${l.id}/unlock`, them.headers, {
        content: doc,
        expectedUpdatedAt: l.updatedAt,
      });
      expect(unlock.status).toBe(404);
    }
    expect((await row(n.id)).locked).toBe(false);
    expect((await row(l.id)).locked).toBe(true);
  });

  it("lock of a missing note is 404 even without a vault", async () => {
    const u = await signUpWithWorkspace(app, email("lk-404-novault"));
    const r = await req(app, "POST", `${notes(u)}/${crypto.randomUUID()}/lock`, u.headers, {
      ...sealed,
      expectedUpdatedAt: now(),
    });
    expect(r.status).toBe(404);
  });

  it("lock with a key version the vault doesn't hold is 400", async () => {
    const u = await withVault("lk-keyver");
    const n = await plainNote(u);
    const r = await req(app, "POST", `${notes(u)}/${n.id}/lock`, u.headers, {
      ...sealed,
      keyVersion: 2,
      expectedUpdatedAt: n.updatedAt,
    });
    expect(r.status).toBe(400);
    expect((await row(n.id)).locked).toBe(false);
  });

  it("lock without a vault is 409", async () => {
    const u = await signUpWithWorkspace(app, email("lk-novault"));
    const n = await plainNote(u);
    const r = await req(app, "POST", `${notes(u)}/${n.id}/lock`, u.headers, {
      ...sealed,
      expectedUpdatedAt: n.updatedAt,
    });
    expect(r.status).toBe(409);
    expect(await errorOf(r)).toBe("Set up locked notes first.");
    const create = await req(app, "POST", notes(u), u.headers, { locked: true, id: crypto.randomUUID(), ...sealed });
    expect(create.status).toBe(409);
    expect(await errorOf(create)).toBe("Set up locked notes first.");
  });

  it("create locked note with client id", async () => {
    const u = await withVault("lk-create");
    const id = crypto.randomUUID();
    const r = await req(app, "POST", notes(u), u.headers, {
      locked: true,
      id,
      title: "Private",
      tags: ["x"],
      ...sealed,
    });
    expect(r.status).toBe(201);
    const out = (await r.json()) as NoteOut & { tags: { name: string }[] };
    expect(out).toMatchObject({ id, title: "Private", locked: true, cipher, iv: sealed.iv, keyVersion: 1, words: 0 });
    expect(out.tags.map((t) => t.name)).toEqual(["x"]);
    expect((await row(id)).bodyText).toBe("");
    const again = await req(app, "POST", notes(u), u.headers, { locked: true, id, ...sealed });
    expect(again.status).toBe(409);
  });

  it("PATCH content on locked note is 400", async () => {
    const u = await withVault("lk-patch-content");
    const n = await lockedNote(u);
    const r = await req(app, "PATCH", `${notes(u)}/${n.id}`, u.headers, { content: body("leak") });
    expect(r.status).toBe(400);
    expect(await errorOf(r)).toBe("This note is locked. Open it to edit.");
    expect((await row(n.id)).bodyText).toBe("");
  });

  it("PATCH cipher on a normal note is 400", async () => {
    const u = await withVault("lk-patch-plain");
    const n = await plainNote(u);
    const r = await req(app, "PATCH", `${notes(u)}/${n.id}`, u.headers, {
      cipher,
      iv: sealed.iv,
      expectedUpdatedAt: n.updatedAt,
    });
    expect(r.status).toBe(400);
    expect((await row(n.id)).cipher).toBeNull();
  });

  it("PATCH cipher with fresh expectedUpdatedAt saves; stale is 409 with updatedAt", async () => {
    const u = await withVault("lk-patch-cipher");
    const n = await lockedNote(u);
    const fresh = await req(app, "PATCH", `${notes(u)}/${n.id}`, u.headers, {
      cipher: "bmV3ZXItY2lwaGVy",
      iv: "BBECAwQFBgcICQoL",
      expectedUpdatedAt: n.updatedAt,
    });
    expect(fresh.status).toBe(200);
    const saved = (await fresh.json()) as NoteOut;
    expect(saved).toMatchObject({ cipher: "bmV3ZXItY2lwaGVy", iv: "BBECAwQFBgcICQoL", locked: true });

    const stale = await req(app, "PATCH", `${notes(u)}/${n.id}`, u.headers, {
      cipher: "c3RhbGUtY2lwaGVy",
      iv: "CCECAwQFBgcICQoL",
      expectedUpdatedAt: n.updatedAt,
    });
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as { updatedAt: string }).updatedAt).toBe(saved.updatedAt);
    expect((await row(n.id)).cipher).toBe("bmV3ZXItY2lwaGVy");

    const missing = await req(app, "PATCH", `${notes(u)}/${crypto.randomUUID()}`, u.headers, {
      cipher,
      iv: sealed.iv,
      expectedUpdatedAt: n.updatedAt,
    });
    expect(missing.status).toBe(404);
  });

  it("PATCH title and pin on locked note works without expectedUpdatedAt", async () => {
    const u = await withVault("lk-patch-title");
    const n = await lockedNote(u);
    const r = await req(app, "PATCH", `${notes(u)}/${n.id}`, u.headers, { title: "Renamed", pinned: true });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ title: "Renamed", pinned: true, locked: true, cipher });
  });

  it("search by body word does not find a locked note; title word does", async () => {
    const u = await withVault("lk-search");
    const n = await lockedNote(u, "Quokkatitle thoughts");
    const list = async (q: string) =>
      ((await (await req(app, "GET", `${notes(u)}?q=${q}`, u.headers)).json()) as NoteOut[]).map((x) => x.id);
    const global = async (q: string) =>
      (
        (await (await req(app, "GET", `/api/w/${u.personalId}/search?q=${q}`, u.headers)).json()) as {
          notes: { items: { id: string; locked: boolean }[] };
        }
      ).notes.items;
    expect(await list("zanzibarword")).not.toContain(n.id);
    expect(await list("quokkatitle")).toContain(n.id);
    expect((await global("zanzibarword")).map((x) => x.id)).not.toContain(n.id);
    const hit = (await global("quokkatitle")).find((x) => x.id === n.id);
    expect(hit?.locked).toBe(true);
  });

  it("export of locked note is 409", async () => {
    const u = await withVault("lk-export");
    const n = await lockedNote(u);
    const r = await req(app, "GET", `${notes(u)}/${n.id}/export`, u.headers);
    expect(r.status).toBe(409);
    expect(await errorOf(r)).toBe("Export locked notes from the note itself while it's open.");
  });

  it("upload to locked note is 409", async () => {
    const u = await withVault("lk-upload");
    const n = await lockedNote(u);
    const fd = new FormData();
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    fd.append("file", new File([png.buffer as ArrayBuffer], "p.png", { type: "image/png" }));
    const built = new Request("http://localhost/", { method: "POST", body: fd });
    const payload = await built.arrayBuffer();
    const r = await app.request(`/api/w/${u.personalId}/files?target=note&id=${n.id}`, {
      method: "POST",
      headers: {
        ...u.headers,
        "content-type": built.headers.get("content-type")!,
        "content-length": String(payload.byteLength),
      },
      body: payload,
    });
    expect(r.status).toBe(409);
    expect(await errorOf(r)).toBe("Locked notes can't have photos or files yet.");
  });

  it("unlock restores content and bodyText", async () => {
    const u = await withVault("lk-unlock");
    const n = await lockedNote(u);
    const r = await req(app, "POST", `${notes(u)}/${n.id}/unlock`, u.headers, {
      content: body("back in the open"),
      expectedUpdatedAt: n.updatedAt,
    });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({
      locked: false,
      cipher: null,
      iv: null,
      keyVersion: null,
      words: 4,
      content: body("back in the open"),
    });
    const dbRow = await row(n.id);
    expect(dbRow.bodyText).toBe("back in the open");
    expect(dbRow.cipher).toBeNull();
    expect(
      (await req(app, "POST", `${notes(u)}/${n.id}/unlock`, u.headers, { content: doc, expectedUpdatedAt: now() }))
        .status,
    ).toBe(409);
    expect(
      (
        await req(app, "POST", `${notes(u)}/${crypto.randomUUID()}/unlock`, u.headers, {
          content: doc,
          expectedUpdatedAt: now(),
        })
      ).status,
    ).toBe(404);
  });

  it("lock with a stale expectedUpdatedAt is 409 with updatedAt and leaves the newer text", async () => {
    const u = await withVault("lk-stale-lock");
    const n = await plainNote(u);
    // Another device edits the plain note after this one loaded it.
    const edit = await req(app, "PATCH", `${notes(u)}/${n.id}`, u.headers, { content: body("newer from phone") });
    expect(edit.status).toBe(200);
    const newer = (await edit.json()) as NoteOut;
    const r = await req(app, "POST", `${notes(u)}/${n.id}/lock`, u.headers, {
      ...sealed,
      expectedUpdatedAt: n.updatedAt,
    });
    expect(r.status).toBe(409);
    const out = (await r.json()) as { error: string; updatedAt: string };
    expect(out.error).toBe("This note changed somewhere else");
    expect(out.updatedAt).toBe(newer.updatedAt);
    const dbRow = await row(n.id);
    expect(dbRow.locked).toBe(false);
    expect(dbRow.cipher).toBeNull();
    expect(dbRow.content).toEqual(body("newer from phone"));
    expect(dbRow.bodyText).toBe("newer from phone");
    // With the fresh updatedAt the lock goes through.
    const fresh = await req(app, "POST", `${notes(u)}/${n.id}/lock`, u.headers, {
      ...sealed,
      expectedUpdatedAt: newer.updatedAt,
    });
    expect(fresh.status).toBe(200);
    expect((await row(n.id)).locked).toBe(true);
  });

  it("lock without expectedUpdatedAt is 400", async () => {
    const u = await withVault("lk-no-expected");
    const n = await plainNote(u);
    expect((await req(app, "POST", `${notes(u)}/${n.id}/lock`, u.headers, sealed)).status).toBe(400);
    expect((await row(n.id)).locked).toBe(false);
  });

  it("unlock with a stale expectedUpdatedAt is 409 with updatedAt and keeps the cipher", async () => {
    const u = await withVault("lk-stale-unlock");
    const n = await lockedNote(u);
    // Another device saves the locked note after this one loaded it.
    const saved = await req(app, "PATCH", `${notes(u)}/${n.id}`, u.headers, {
      cipher: "bmV3ZXItY2lwaGVy",
      iv: "BBECAwQFBgcICQoL",
      expectedUpdatedAt: n.updatedAt,
    });
    expect(saved.status).toBe(200);
    const newer = (await saved.json()) as NoteOut;
    const r = await req(app, "POST", `${notes(u)}/${n.id}/unlock`, u.headers, {
      content: body("old copy"),
      expectedUpdatedAt: n.updatedAt,
    });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { updatedAt: string }).updatedAt).toBe(newer.updatedAt);
    const dbRow = await row(n.id);
    expect(dbRow.locked).toBe(true);
    expect(dbRow.cipher).toBe("bmV3ZXItY2lwaGVy");
    expect(dbRow.bodyText).toBe("");
    const fresh = await req(app, "POST", `${notes(u)}/${n.id}/unlock`, u.headers, {
      content: body("new copy"),
      expectedUpdatedAt: newer.updatedAt,
    });
    expect(fresh.status).toBe(200);
    expect(await fresh.json()).toMatchObject({ locked: false, content: body("new copy") });
  });

  it("account export contains cipher, not the text", async () => {
    const u = await withVault("lk-acct");
    await lockedNote(u);
    const r = await req(app, "GET", "/api/me/export", u.headers);
    expect(r.status).toBe(200);
    const text = await r.text();
    expect(text).toContain(cipher);
    expect(text).not.toContain("zanzibarword");
    const out = JSON.parse(text) as { noteVault: Record<string, unknown>; lockedNotesNote: string };
    expect(out.lockedNotesNote).toBe("Locked notes need your passphrase or recovery phrase to read.");
    expect(out.noteVault).toMatchObject({
      kdf: "argon2id",
      kdfParams: vault.kdfParams,
      salt: vault.salt,
      wrappedByPassphrase: vault.wrappedByPassphrase,
      keyVersion: 1,
    });
    expect(out.noteVault).not.toHaveProperty("userId");
  });
});

describe("auto-lock preference", () => {
  const { app } = setupApp();

  it("notesAutoLock defaults to 5m and saves 15m", async () => {
    const u = await signUp(app, `autolock-${crypto.randomUUID()}@example.com`);
    const get = async () =>
      ((await (await req(app, "GET", "/api/me", u.headers)).json()) as { preferences: { notesAutoLock: string } })
        .preferences.notesAutoLock;
    expect(await get()).toBe("5m");
    const r = await req(app, "PATCH", "/api/me/preferences", u.headers, { notesAutoLock: "15m" });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { notesAutoLock: string }).notesAutoLock).toBe("15m");
    expect(await get()).toBe("15m");
  });
});

describe("passkeys", () => {
  const { app } = setupApp();
  const email = (n: string) => `${n}-${crypto.randomUUID()}@example.com`;
  const url = "/api/me/note-vault";
  const cred = () => crypto.randomUUID().replaceAll("-", "") + "abcd";
  const salt = `${"A".repeat(43)}=`;
  const passkey = (over: Record<string, unknown> = {}) => ({
    credentialId: cred(),
    name: "Pixel 8",
    prfSalt: salt,
    wrappedByPasskey: b64(80),
    keyVersion: 1,
    transports: ["internal"],
    ...over,
  });
  type Listed = { id: string; credentialId: string }[];
  const list = async (u: Awaited<ReturnType<typeof signUp>>) =>
    ((await (await req(app, "GET", url, u.headers)).json()) as { passkeys: Listed }).passkeys;
  const withVault = async (n: string) => {
    const u = await signUp(app, email(n));
    expect((await req(app, "POST", url, u.headers, vault)).status).toBe(201);
    return u;
  };

  it("adds, lists, marks used and deletes a passkey", async () => {
    const u = await withVault("pk-crud");
    const body = passkey();
    const added = await req(app, "POST", `${url}/passkeys`, u.headers, body);
    expect(added.status).toBe(201);
    const row = (await added.json()) as { id: string };
    const listed = await list(u);
    expect(listed).toHaveLength(1);
    expect(Object.keys(listed[0]!).sort()).toEqual(
      [
        "createdAt",
        "credentialId",
        "id",
        "keyVersion",
        "lastUsedAt",
        "name",
        "prfSalt",
        "transports",
        "wrappedByPasskey",
      ].sort(),
    );
    expect(listed[0]).toMatchObject({ ...body, id: row.id, lastUsedAt: null });
    expect((await req(app, "POST", `${url}/passkeys/${row.id}/used`, u.headers)).status).toBe(204);
    const used = (await list(u)) as unknown as { lastUsedAt: string | null }[];
    expect(used[0]!.lastUsedAt).not.toBeNull();
    expect((await req(app, "DELETE", `${url}/passkeys/${row.id}`, u.headers)).status).toBe(204);
    expect(await list(u)).toEqual([]);
  });

  it("is 404 without a vault", async () => {
    const u = await signUp(app, email("pk-novault"));
    expect((await req(app, "POST", `${url}/passkeys`, u.headers, passkey())).status).toBe(404);
  });

  it("refuses a wrong keyVersion with 400", async () => {
    const u = await withVault("pk-version");
    const res = await req(app, "POST", `${url}/passkeys`, u.headers, passkey({ keyVersion: 2 }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("This key is out of date.");
  });

  it("refuses a 31-byte salt with 400", async () => {
    const u = await withVault("pk-salt");
    const res = await req(app, "POST", `${url}/passkeys`, u.headers, passkey({ prfSalt: `${"A".repeat(41)}=` }));
    expect(res.status).toBe(400);
  });

  it("caps at 10 devices", async () => {
    const u = await withVault("pk-cap");
    for (let i = 0; i < 10; i++)
      expect((await req(app, "POST", `${url}/passkeys`, u.headers, passkey())).status).toBe(201);
    const res = await req(app, "POST", `${url}/passkeys`, u.headers, passkey());
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe("You can add up to 10 devices.");
  });

  it("refuses a duplicate credentialId with 409", async () => {
    const u = await withVault("pk-dup");
    const body = passkey();
    expect((await req(app, "POST", `${url}/passkeys`, u.headers, body)).status).toBe(201);
    const res = await req(app, "POST", `${url}/passkeys`, u.headers, body);
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe("This device is already added.");
  });

  it("keeps a credential unique across people", async () => {
    const a = await withVault("pk-dup-a");
    const b = await withVault("pk-dup-b");
    const body = passkey();
    expect((await req(app, "POST", `${url}/passkeys`, a.headers, body)).status).toBe(201);
    expect((await req(app, "POST", `${url}/passkeys`, b.headers, body)).status).toBe(409);
  });

  it("another user's delete or used is 404 and the row stays", async () => {
    const owner = await withVault("pk-owner");
    const other = await withVault("pk-other");
    const row = (await (await req(app, "POST", `${url}/passkeys`, owner.headers, passkey())).json()) as { id: string };
    expect((await req(app, "DELETE", `${url}/passkeys/${row.id}`, other.headers)).status).toBe(404);
    expect((await req(app, "POST", `${url}/passkeys/${row.id}/used`, other.headers)).status).toBe(404);
    expect((await list(owner)).map((p) => p.id)).toEqual([row.id]);
  });

  it("survives a passphrase change", async () => {
    const u = await withVault("pk-patch");
    await req(app, "POST", `${url}/passkeys`, u.headers, passkey());
    const current = (await (await req(app, "GET", url, u.headers)).json()) as { updatedAt: string };
    const res = await req(app, "PATCH", url, u.headers, {
      wrappedByPassphrase: b64(84),
      expectedUpdatedAt: current.updatedAt,
    });
    expect(res.status).toBe(200);
    expect(await list(u)).toHaveLength(1);
  });

  it("reset removes passkeys and turns the diary lock off", async () => {
    const u = await withVault("pk-reset");
    await req(app, "POST", `${url}/passkeys`, u.headers, passkey());
    expect((await req(app, "PATCH", "/api/me/preferences", u.headers, { diaryLock: true })).status).toBe(200);
    const lock = async () =>
      ((await (await req(app, "GET", "/api/me", u.headers)).json()) as { preferences: { diaryLock: boolean } })
        .preferences.diaryLock;
    expect(await lock()).toBe(true);
    expect((await req(app, "DELETE", url, u.headers)).status).toBe(204);
    expect(await lock()).toBe(false);
    expect((await req(app, "POST", url, u.headers, vault)).status).toBe(201);
    expect(await list(u)).toEqual([]);
  });

  it("saves the diaryLock preference", async () => {
    const u = await signUp(app, email("pk-pref"));
    const r = await req(app, "PATCH", "/api/me/preferences", u.headers, { diaryLock: true });
    expect(((await r.json()) as { diaryLock: boolean }).diaryLock).toBe(true);
    const me = (await (await req(app, "GET", "/api/me", u.headers)).json()) as { preferences: { diaryLock: boolean } };
    expect(me.preferences.diaryLock).toBe(true);
  });
});
