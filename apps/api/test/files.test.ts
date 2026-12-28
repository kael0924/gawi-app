import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, schema } from "@gawi/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayIn } from "../src/lib/dates.ts";
import { saveUpload } from "../src/modules/files/service.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
const DIR = mkdtempSync(join(tmpdir(), "gawi-files-"));
beforeAll(() => {
  process.env.FILES_DIR = DIR;
});
afterAll(() => db.$pool.end());

const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
type U = Awaited<ReturnType<typeof signUpWithWorkspace>>;
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;
const person = () => signUpWithWorkspace(app, `fl-${uniq()}@example.com`);

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9, 9]);
const PDF = new TextEncoder().encode("%PDF-1.7\nhello");
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const HTML = new TextEncoder().encode("<html><script>alert(1)</script></html>");

/** Sent the way a browser sends it: real multipart body, content-type with boundary, content-length. */
async function upload(
  u: { headers: Record<string, string> },
  path: string,
  bytes: Uint8Array,
  name = "photo.png",
  type = "image/png",
) {
  const fd = new FormData();
  fd.append("file", new File([bytes.slice().buffer as ArrayBuffer], name, { type }));
  const built = new Request("http://localhost/", { method: "POST", body: fd });
  const body = await built.arrayBuffer();
  return app.request(path, {
    method: "POST",
    headers: {
      ...u.headers,
      "content-type": built.headers.get("content-type")!,
      "content-length": String(body.byteLength),
    },
    body,
  });
}
async function note(u: U, ws = u.personalId) {
  const r = await req(app, "POST", `/api/w/${ws}/notes`, u.headers, { title: "Trip" });
  expect(r.status).toBe(201);
  return (await r.json()) as { id: string };
}
const attachPath = (ws: string, id: string, target = "note") => `/api/w/${ws}/files?target=${target}&id=${id}`;
type FileView = { id: string; name: string; contentType: string; size: number; url: string };
const storedCount = () =>
  existsSync(DIR) ? readdirSync(DIR, { recursive: true }).filter((f) => String(f).includes(".")).length : 0;

/** A shared workspace owned by `owner`, with `others` added directly as members of the given role. */
async function shared(owner: U, others: [U, string][]) {
  await db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, owner.userId));
  const r = await req(app, "POST", "/api/auth/organization/create", owner.headers, {
    name: "Home",
    slug: `fl-${uniq()}`,
  });
  const ws = ((await r.json()) as { id: string }).id;
  for (const [u, role] of others)
    await db.insert(schema.member).values({ organizationId: ws, userId: u.userId, role, createdAt: new Date() });
  return ws;
}

describe("attachments", () => {
  it("stores a photo on a note and serves it only through the checked, sandboxed route", async () => {
    const u = await person();
    const n = await note(u);
    const r = await upload(u, attachPath(u.personalId, n.id), PNG, "../../etc/beach\u202e.png", "text/html");
    expect(r.status).toBe(201);
    const f = (await r.json()) as FileView & { pathname?: string };
    // Type comes from the bytes, not the browser; the name is cleaned; the storage path stays on the server.
    expect(f).toMatchObject({
      contentType: "image/png",
      name: "beach.png",
      size: PNG.length,
      url: `/api/files/${f.id}`,
    });
    expect(f.pathname).toBeUndefined();

    const list = await json<FileView[]>(req(app, "GET", attachPath(u.personalId, n.id), u.headers));
    expect(list.map((x) => x.id)).toEqual([f.id]);

    const got = await req(app, "GET", f.url, u.headers);
    expect(got.status).toBe(200);
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(PNG);
    expect(got.headers.get("content-type")).toBe("image/png");
    expect(got.headers.get("x-content-type-options")).toBe("nosniff");
    expect(got.headers.get("content-security-policy")).toContain("sandbox");
    expect(got.headers.get("content-disposition")).toMatch(/^inline/);
  });

  it("refuses anything that isn't really a photo or PDF, big files, and missing items", async () => {
    const u = await person();
    const n = await note(u);
    const p = attachPath(u.personalId, n.id);
    expect((await upload(u, p, SVG, "x.svg", "image/svg+xml")).status).toBe(400);
    expect((await upload(u, p, HTML, "x.png", "image/png")).status).toBe(400);
    expect((await upload(u, p, new Uint8Array(0))).status).toBe(400);
    const big = new Uint8Array(4 * 1024 * 1024 + 10);
    big.set(PNG);
    expect((await upload(u, p, big)).status).toBe(413);
    expect((await upload(u, attachPath(u.personalId, crypto.randomUUID()), PNG)).status).toBe(404);
    // A form on another site can send multipart: refused without our Origin, and nowhere but the upload routes.
    expect((await upload({ headers: { cookie: u.cookie, origin: "https://evil.example" } }, p, PNG)).status).toBe(403);
    expect((await upload({ headers: { cookie: u.cookie } }, p, PNG)).status).toBe(403);
    expect((await upload(u, `/api/w/${u.personalId}/notes`, PNG)).status).toBe(415);
    // Ordinary JSON requests keep the small limit.
    const huge = await req(app, "POST", `/api/w/${u.personalId}/notes`, u.headers, { title: "x".repeat(600_000) });
    expect(huge.status).toBe(413);
  });

  it("PDFs download instead of opening inside Gawi", async () => {
    const u = await person();
    const n = await note(u);
    const f = await json<FileView>(upload(u, attachPath(u.personalId, n.id), PDF, "Lease.pdf", "application/pdf"));
    expect(f.contentType).toBe("application/pdf");
    const got = await req(app, "GET", f.url, u.headers);
    expect(got.headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''Lease.pdf");
  });

  it("only members see a workspace's files; viewers can look but not add", async () => {
    const owner = await person();
    const viewer = await person();
    const stranger = await person();
    const ws = await shared(owner, [[viewer, "viewer"]]);
    const n = await note(owner, ws);
    const f = await json<FileView>(upload(owner, attachPath(ws, n.id), JPG, "a.jpg", "image/jpeg"));
    expect((await req(app, "GET", f.url, viewer.headers)).status).toBe(200);
    expect((await req(app, "GET", f.url, stranger.headers)).status).toBe(404);
    expect((await req(app, "GET", attachPath(ws, n.id), stranger.headers)).status).toBe(404);
    expect((await upload(viewer, attachPath(ws, n.id), PNG)).status).toBe(403);
    expect((await req(app, "DELETE", `/api/w/${ws}/files/${f.id}`, viewer.headers)).status).toBe(403);
    // Someone else's note id can't be borrowed from another workspace.
    const mine = await note(stranger);
    expect((await upload(owner, attachPath(ws, mine.id), PNG)).status).toBe(404);
    expect((await req(app, "GET", f.url, { origin: "http://localhost:3000" })).status).toBe(401);
  });

  it("deleting the note, a diary day or a task deletes its files from storage", async () => {
    const u = await person();
    const n = await note(u);
    const before = storedCount();
    await upload(u, attachPath(u.personalId, n.id), PNG);
    await upload(u, attachPath(u.personalId, n.id), PDF, "a.pdf", "application/pdf");
    expect(storedCount()).toBe(before + 2);
    expect((await req(app, "DELETE", `/api/w/${u.personalId}/notes/${n.id}`, u.headers)).status).toBe(204);
    expect(storedCount()).toBe(before);
    const rows = await db.select().from(schema.files).where(eq(schema.files.targetId, n.id));
    expect(rows).toHaveLength(0);

    const t = await json<{ id: string }>(
      req(app, "POST", `/api/w/${u.personalId}/tasks`, u.headers, { title: "Pay rent" }),
    );
    const tf = await json<FileView>(upload(u, attachPath(u.personalId, t.id, "task"), PDF, "r.pdf"));
    expect((await req(app, "DELETE", `/api/w/${u.personalId}/tasks/${t.id}`, u.headers)).status).toBe(204);
    expect((await req(app, "GET", tf.url, u.headers)).status).toBe(404);
    expect(storedCount()).toBe(before);
  });

  it("a lock that lands after the route's check still stops the file, and the stored bytes are removed", async () => {
    const u = await person();
    const n = await note(u);
    // The route already saw an unlocked note; now another device locks it before the row is written.
    await db
      .update(schema.notes)
      .set({ locked: true, cipher: "c2VhbGVk", iv: "AAECAwQFBgcICQoL", keyVersion: 1 })
      .where(eq(schema.notes.id, n.id));
    const before = storedCount();
    const err = await saveUpload(db, {
      userId: u.userId,
      workspaceId: u.personalId,
      purpose: "attachment",
      target: { type: "note", id: n.id },
      file: new File([PNG.slice().buffer as ArrayBuffer], "late.png", { type: "image/png" }),
    }).catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 409, message: "Locked notes can't have photos or files yet." });
    expect(await db.select().from(schema.files).where(eq(schema.files.targetId, n.id))).toHaveLength(0);
    expect(storedCount()).toBe(before);
  });

  it("removing one file deletes it", async () => {
    const u = await person();
    const n = await note(u);
    const f = await json<FileView>(upload(u, attachPath(u.personalId, n.id), PNG));
    expect((await req(app, "DELETE", `/api/w/${u.personalId}/files/${f.id}`, u.headers)).status).toBe(204);
    expect((await req(app, "GET", f.url, u.headers)).status).toBe(404);
  });
});

describe("avatars", () => {
  it("sets, replaces and clears your picture; people you share with see it, strangers don't", async () => {
    const u = await person();
    const friend = await person();
    const stranger = await person();
    await shared(u, [[friend, "member"]]);
    const before = storedCount();
    const a = await json<{ image: string }>(upload(u, "/api/me/avatar", PNG));
    expect(a.image).toMatch(/^\/api\/files\/[0-9a-f-]{36}$/);
    const [row] = await db.select({ image: schema.user.image }).from(schema.user).where(eq(schema.user.id, u.userId));
    expect(row?.image).toBe(a.image);
    expect((await req(app, "GET", a.image, friend.headers)).status).toBe(200);
    expect((await req(app, "GET", a.image, stranger.headers)).status).toBe(404);

    const b = await json<{ image: string }>(upload(u, "/api/me/avatar", JPG, "me.jpg", "image/jpeg"));
    expect(b.image).not.toBe(a.image);
    expect((await req(app, "GET", a.image, u.headers)).status).toBe(404);
    expect(storedCount()).toBe(before + 1);

    expect((await upload(u, "/api/me/avatar", PDF, "x.pdf", "application/pdf")).status).toBe(400);
    expect((await req(app, "DELETE", "/api/me/avatar", u.headers)).status).toBe(204);
    expect(storedCount()).toBe(before);
    // Better Auth's own update-user still can't point the picture somewhere else.
    await req(app, "POST", "/api/auth/update-user", u.headers, { image: "https://tracker.example/p.png" });
    const [after] = await db.select({ image: schema.user.image }).from(schema.user).where(eq(schema.user.id, u.userId));
    expect(after?.image).toBeNull();
  });

  it("workspace picture: admins and owners set it, members can't, only members see it", async () => {
    const owner = await person();
    const member = await person();
    const stranger = await person();
    const ws = await shared(owner, [[member, "member"]]);
    expect((await upload(member, `/api/w/${ws}/files/image`, PNG)).status).toBe(403);
    const r = await json<{ logo: string }>(upload(owner, `/api/w/${ws}/files/image`, PNG));
    const [org] = await db
      .select({ logo: schema.organization.logo })
      .from(schema.organization)
      .where(eq(schema.organization.id, ws));
    expect(org?.logo).toBe(r.logo);
    expect((await req(app, "GET", r.logo, member.headers)).status).toBe(200);
    expect((await req(app, "GET", r.logo, stranger.headers)).status).toBe(404);
    expect((await req(app, "DELETE", `/api/w/${ws}/files/image`, owner.headers)).status).toBe(204);
    expect((await req(app, "GET", r.logo, owner.headers)).status).toBe(404);
  });
});

describe("cleanup", () => {
  it("reopening a repeating task removes the next copy's files with it", async () => {
    const u = await person();
    const base = `/api/w/${u.personalId}/tasks`;
    const today = todayIn("Asia/Manila");
    const t = await json<{ id: string }>(
      req(app, "POST", base, u.headers, { title: "Water plants", dueDate: today, recurrence: "FREQ=WEEKLY" }),
    );
    const done = await json<{ next: { id: string } }>(
      req(app, "PATCH", `${base}/${t.id}`, u.headers, { status: "done" }),
    );
    const f = await json<FileView>(upload(u, attachPath(u.personalId, done.next.id, "task"), PNG));
    await req(app, "PATCH", `${base}/${t.id}`, u.headers, { status: "todo" });
    expect((await req(app, "GET", f.url, u.headers)).status).toBe(404);
    const rows = await db.select().from(schema.files).where(eq(schema.files.id, f.id));
    expect(rows).toHaveLength(0);
  });

  it("clearing a diary day's words keeps the day while it still holds photos", async () => {
    const u = await person();
    const today = todayIn("Asia/Manila");
    const day = `/api/w/${u.personalId}/diary/${today}`;
    const saved = await json<{ entry: { id: string } }>(req(app, "PUT", day, u.headers, { mood: 4 }));
    const f = await json<FileView>(upload(u, attachPath(u.personalId, saved.entry.id, "diary"), PNG));
    const cleared = await json<{ entry: { id: string } | null }>(req(app, "PUT", day, u.headers, { mood: null }));
    expect(cleared.entry?.id).toBe(saved.entry.id);
    expect((await req(app, "GET", f.url, u.headers)).status).toBe(200);
    // Deleting the day deletes the photo.
    expect((await req(app, "DELETE", day, u.headers)).status).toBe(204);
    expect((await req(app, "GET", f.url, u.headers)).status).toBe(404);
  });

  it("an app admin removing someone removes their personal files and avatar", async () => {
    const admin = await person();
    await db.update(schema.user).set({ role: "admin" }).where(eq(schema.user.id, admin.userId));
    const u = await person();
    const n = await note(u);
    const before = storedCount();
    await upload(u, attachPath(u.personalId, n.id), PNG);
    await upload(u, "/api/me/avatar", PNG);
    expect(storedCount()).toBe(before + 2);
    // Better Auth's own remove-user is off; Gawi's route runs the full account deletion.
    expect((await req(app, "POST", "/api/auth/admin/remove-user", admin.headers, { userId: u.userId })).status).toBe(
      404,
    );
    expect((await req(app, "DELETE", `/api/admin/users/${u.userId}`, u.headers)).status).toBe(404);
    const r = await req(app, "DELETE", `/api/admin/users/${u.userId}`, admin.headers);
    expect(r.status).toBe(204);
    expect(storedCount()).toBe(before);
    const left = await db.select().from(schema.organization).where(eq(schema.organization.id, u.personalId));
    expect(left).toHaveLength(0);
  });

  it("deleting a workspace or an account deletes its stored files", async () => {
    const owner = await person();
    const ws = await shared(owner, []);
    const n = await note(owner, ws);
    const before = storedCount();
    await upload(owner, attachPath(ws, n.id), PNG);
    await upload(owner, `/api/w/${ws}/files/image`, PNG);
    expect(storedCount()).toBe(before + 2);
    const del = await req(app, "POST", "/api/auth/organization/delete", owner.headers, { organizationId: ws });
    expect(del.status).toBe(200);
    expect(storedCount()).toBe(before);

    const pn = await note(owner);
    await upload(owner, attachPath(owner.personalId, pn.id), PNG);
    await upload(owner, "/api/me/avatar", PNG);
    expect(storedCount()).toBe(before + 2);
    const gone = await req(app, "POST", "/api/me/delete", owner.headers, { password: "correct-horse-1" });
    expect([200, 204]).toContain(gone.status);
    expect(storedCount()).toBe(before);
  });

  it("someone leaving for good: their files in a shared workspace stay, handed to the owner", async () => {
    const owner = await person();
    const member = await person();
    const ws = await shared(owner, [[member, "member"]]);
    const n = await note(owner, ws);
    const f = await json<FileView>(upload(member, attachPath(ws, n.id), PNG));
    const before = storedCount();
    const gone = await req(app, "POST", "/api/me/delete", member.headers, { password: "correct-horse-1" });
    expect([200, 204]).toContain(gone.status);
    const [row] = await db.select().from(schema.files).where(eq(schema.files.id, f.id));
    expect(row?.createdBy).toBe(owner.userId);
    expect(storedCount()).toBe(before);
    expect((await req(app, "GET", f.url, owner.headers)).status).toBe(200);
  });
});
