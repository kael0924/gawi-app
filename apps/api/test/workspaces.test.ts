import { eq, schema } from "@gawi/db";
import { afterAll, describe, expect, it } from "vitest";
import { outbox } from "../src/lib/mailer.ts";
import { requireWorkspace } from "../src/middleware/auth.ts";
import { setupApp, signUp } from "./helpers.ts";

const { db, app } = setupApp();
afterAll(() => db.$pool.end());

// Test-only routes that exercise the workspace guard.
app.get("/api/test/:workspaceId/read", requireWorkspace(), (c) => c.json(c.var.workspace));
app.get("/api/test/:workspaceId/write", requireWorkspace({ minRole: "member" }), (c) => c.json({ ok: true }));
app.get("/api/test/:workspaceId/diary", requireWorkspace({ personalOnly: true }), (c) => c.json({ ok: true }));

type Me = { workspaces: { id: string; kind: string }[] };
const post = (path: string, headers: Record<string, string>, body: unknown) =>
  app.request(`/api/auth${path}`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const markVerified = (email: string) =>
  db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.email, email));
const personalOf = async (headers: Record<string, string>) =>
  ((await (await app.request("/api/me", { headers })).json()) as Me).workspaces.find((w) => w.kind === "personal")!.id;

describe("personal workspace privacy", () => {
  it("cannot invite anyone into a personal workspace", async () => {
    const a = await signUp(app, "owner1@example.com");
    const ws = await personalOf(a.headers);
    const res = await post("/organization/invite-member", a.headers, {
      email: "friend@example.com",
      role: "member",
      organizationId: ws,
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it("cannot delete a personal workspace", async () => {
    const a = await signUp(app, "owner2@example.com");
    const ws = await personalOf(a.headers);
    const res = await post("/organization/delete", a.headers, { organizationId: ws });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await personalOf(a.headers)).toBe(ws);
  });

  it("can still invite into a shared workspace", async () => {
    const a = await signUp(app, "owner3@example.com");
    await markVerified("owner3@example.com");
    const created = await post("/organization/create", a.headers, { name: "Household", slug: "household-owner3" });
    expect(created.status).toBe(200);
    const org = (await created.json()) as { id: string; kind: string };
    expect(org.kind).toBe("shared");
    const res = await post("/organization/invite-member", a.headers, {
      email: "paolo3@example.com",
      role: "member",
      organizationId: org.id,
    });
    expect(res.status).toBe(200);
  });

  it("an unverified account cannot send invites, and invite emails carry no names the inviter typed", async () => {
    const a = await signUp(app, "owner4@example.com", "Click http://phish.example");
    const org = (await (
      await post("/organization/create", a.headers, { name: "Prize http://phish.example", slug: "prize-owner4" })
    ).json()) as { id: string };
    const invite = () =>
      post("/organization/invite-member", a.headers, {
        email: "target4@example.com",
        role: "member",
        organizationId: org.id,
      });
    const refused = await invite();
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { message?: string }).message).toMatch(/verify your email/i);
    expect(outbox.some((m) => m.to === "target4@example.com")).toBe(false);

    await markVerified("owner4@example.com");
    expect((await invite()).status).toBe(200);
    const mail = [...outbox].reverse().find((m) => m.to === "target4@example.com")!;
    expect(`${mail.subject} ${mail.text}`).not.toMatch(/phish|Prize|Click/);
  });
});

describe("invitations", () => {
  it("an unverified account cannot accept an invitation sent to its address", async () => {
    const owner = await signUp(app, "inviter@example.com");
    await markVerified("inviter@example.com");
    const org = (await (
      await post("/organization/create", owner.headers, { name: "Team", slug: "team-inviter" })
    ).json()) as {
      id: string;
    };
    const inv = (await (
      await post("/organization/invite-member", owner.headers, {
        email: "victim@example.com",
        role: "member",
        organizationId: org.id,
      })
    ).json()) as { id: string };
    // Someone signs up with the invitee's address but never verifies it.
    const impostor = await signUp(app, "victim@example.com");
    expect(inv.id).toBeTruthy();
    const res = await post("/organization/accept-invitation", impostor.headers, { invitationId: inv.id });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { message?: string }).message).toMatch(/verif/i);
    const me = (await (await app.request("/api/me", { headers: impostor.headers })).json()) as Me;
    expect(me.workspaces.map((w) => w.id)).not.toContain(org.id);
  });
});

describe("requireWorkspace", () => {
  it("lets the owner in and returns their role", async () => {
    const a = await signUp(app, "guard1@example.com");
    const ws = await personalOf(a.headers);
    const res = await app.request(`/api/test/${ws}/read`, { headers: a.headers });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: ws, role: "owner", kind: "personal" });
  });

  it("hides another user's workspace (404)", async () => {
    const a = await signUp(app, "guard2@example.com");
    const b = await signUp(app, "guard3@example.com");
    const ws = await personalOf(a.headers);
    expect((await app.request(`/api/test/${ws}/read`, { headers: b.headers })).status).toBe(404);
  });

  it("returns 404 for a malformed workspace id and 401 without a session", async () => {
    const a = await signUp(app, "guard4@example.com");
    expect((await app.request("/api/test/not-a-uuid/read", { headers: a.headers })).status).toBe(404);
    expect((await app.request("/api/test/not-a-uuid/read")).status).toBe(401);
  });

  it("enforces minimum role and personal-only areas", async () => {
    const a = await signUp(app, "guard5@example.com");
    const b = await signUp(app, "guard6@example.com");
    const created = await post("/organization/create", a.headers, { name: "Family", slug: "family-guard5" });
    const org = (await created.json()) as { id: string };
    // Add B as a viewer directly (invitation emails are not wired up yet).
    const { schema } = await import("@gawi/db");
    const bId = ((await (await app.request("/api/me", { headers: b.headers })).json()) as { user: { id: string } }).user
      .id;
    await db
      .insert(schema.member)
      .values({ organizationId: org.id, userId: bId, role: "viewer", createdAt: new Date() });
    expect((await app.request(`/api/test/${org.id}/read`, { headers: b.headers })).status).toBe(200);
    expect((await app.request(`/api/test/${org.id}/write`, { headers: b.headers })).status).toBe(403);
    expect((await app.request(`/api/test/${org.id}/write`, { headers: a.headers })).status).toBe(200);
    expect((await app.request(`/api/test/${org.id}/diary`, { headers: a.headers })).status).toBe(403);
    const personal = await personalOf(a.headers);
    expect((await app.request(`/api/test/${personal}/diary`, { headers: a.headers })).status).toBe(200);
    // An unknown role grants nothing.
    const { eq, and } = await import("@gawi/db");
    await db
      .update(schema.member)
      .set({ role: "superuser" })
      .where(and(eq(schema.member.organizationId, org.id), eq(schema.member.userId, bId)));
    expect((await app.request(`/api/test/${org.id}/read`, { headers: b.headers })).status).toBe(403);
  });
});

describe("app admins", () => {
  it("can list users but cannot impersonate anyone", async () => {
    const { eq, schema } = await import("@gawi/db");
    const adm = await signUp(app, "boss@example.com");
    await db.update(schema.user).set({ role: "admin" }).where(eq(schema.user.email, "boss@example.com"));
    const target = await signUp(app, "target@example.com");
    const targetId = (
      (await (await app.request("/api/me", { headers: target.headers })).json()) as { user: { id: string } }
    ).user.id;
    const list = await app.request("/api/auth/admin/list-users", { headers: adm.headers });
    expect(list.status).toBe(200);
    const imp = await post("/admin/impersonate-user", adm.headers, { userId: targetId });
    expect(imp.status).toBe(403);
    const pw = await post("/admin/set-user-password", adm.headers, { userId: targetId, newPassword: "taken-over-123" });
    expect(pw.status).toBe(403);
  });
});
