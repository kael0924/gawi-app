import { afterAll, describe, expect, it } from "vitest";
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
