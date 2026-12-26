import { and, eq, schema } from "@gawi/db";
import { afterAll, describe, expect, it, vi } from "vitest";
import { outbox } from "../src/lib/mailer.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;
type User = Awaited<ReturnType<typeof signUpWithWorkspace>>;

async function sharedHome(owner: User, members: User[]) {
  const org = await json<{ id: string }>(
    req(app, "POST", "/api/auth/organization/create", owner.headers, { name: "Home", slug: `home-a-${uniq()}` }),
  );
  for (const m of members)
    await db
      .insert(schema.member)
      .values({ organizationId: org.id, userId: m.userId, role: "member", createdAt: new Date() });
  return org.id;
}
const task = (u: User, ws: string, title: string) => req(app, "POST", `/api/w/${ws}/tasks`, u.headers, { title });

describe("export", () => {
  it("has your personal data and what you made in shared workspaces, nothing of anyone else's, no secrets", async () => {
    const a = await signUpWithWorkspace(app, `ex-a-${uniq()}@example.com`);
    const b = await signUpWithWorkspace(app, `ex-b-${uniq()}@example.com`);
    const home = await sharedHome(b, [a]);
    await task(a, a.personalId, "A private");
    await task(a, home, "A shared");
    await task(b, home, "B shared");
    await task(b, b.personalId, "B private");
    await req(app, "PATCH", "/api/me/preferences", a.headers, { theme: "dark" });

    const r = await req(app, "GET", "/api/me/export", a.headers);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-disposition")).toMatch(
      /^attachment; filename="gawi-export-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    const text = await r.text();
    const out = JSON.parse(text) as {
      account: { id: string };
      personal: Record<string, { theme?: string }[]>;
      data: Record<string, { title?: string; createdBy?: string }[]>;
    };
    expect(out.account.id).toBe(a.userId);
    expect(out.data.tasks?.map((t) => t.title).sort()).toEqual(["A private", "A shared"]);
    expect(out.personal.user_preferences?.[0]?.theme).toBe("dark");
    expect(text).not.toContain(b.userId);
    for (const secret of ["password", "token", "p256dh", '"auth"', "endpoint"]) expect(text).not.toContain(secret);
    expect(Object.keys(out.data)).not.toContain("notifications");
  });
});

describe("delete account", () => {
  it("needs the password, removes personal data, and hands shared rows to the owner", async () => {
    const aEmail = `del-a-${uniq()}@example.com`;
    const a = await signUpWithWorkspace(app, aEmail);
    const b = await signUpWithWorkspace(app, `del-b-${uniq()}@example.com`);
    const home = await sharedHome(b, [a]);
    await task(a, a.personalId, "A private");
    await task(a, home, "A shared");
    await req(app, "POST", `/api/w/${home}/reminders`, a.headers, {
      kind: "task",
      targetId: (
        await db
          .select()
          .from(schema.tasks)
          .where(and(eq(schema.tasks.workspaceId, home), eq(schema.tasks.title, "A shared")))
      )[0]!.id,
      offsetMinutes: 0,
    });

    expect((await req(app, "POST", "/api/me/delete", a.headers, { password: "wrong-password-1" })).status).toBe(400);
    expect((await req(app, "POST", "/api/me/delete", a.headers, {})).status).toBe(400);
    const ok = await req(app, "POST", "/api/me/delete", a.headers, { password: "correct-horse-1" });
    expect(ok.status).toBe(200);
    // A goodbye email, sent only after the delete went through, with nothing the person typed in it.
    await vi.waitFor(() => expect(outbox.some((m) => m.to === aEmail && m.kind === "account-deleted")).toBe(true));
    const bye = outbox.find((m) => m.to === aEmail && m.kind === "account-deleted")!;
    expect(bye.subject).toBe("Your Gawi account is deleted");
    expect(bye.text.toLowerCase()).toContain("thank you for the days");
    expect(bye.html).toContain("<html");

    expect(await db.select().from(schema.user).where(eq(schema.user.id, a.userId))).toHaveLength(0);
    expect(await db.select().from(schema.organization).where(eq(schema.organization.id, a.personalId))).toHaveLength(0);
    expect(await db.select().from(schema.tasks).where(eq(schema.tasks.workspaceId, a.personalId))).toHaveLength(0);
    const [kept] = await db.select().from(schema.tasks).where(eq(schema.tasks.workspaceId, home));
    expect(kept?.createdBy).toBe(b.userId);
    expect(await db.select().from(schema.reminders).where(eq(schema.reminders.workspaceId, home))).toHaveLength(0);
    expect((await req(app, "GET", "/api/me", a.headers)).status).toBe(401);
    // The owner still has the shared workspace.
    expect((await req(app, "GET", `/api/w/${home}/tasks`, b.headers)).status).toBe(200);
  });

  it("refuses while you own a shared workspace with other people; a workspace only you are in goes with you", async () => {
    const owner = await signUpWithWorkspace(app, `del-o-${uniq()}@example.com`);
    const other = await signUpWithWorkspace(app, `del-m-${uniq()}@example.com`);
    const busy = await sharedHome(owner, [other]);
    const r = await req(app, "POST", "/api/me/delete", owner.headers, { password: "correct-horse-1" });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { error: string }).error).toMatch(/You own Home/);
    expect(await db.select().from(schema.user).where(eq(schema.user.id, owner.userId))).toHaveLength(1);

    const solo = await signUpWithWorkspace(app, `del-s-${uniq()}@example.com`);
    const alone = await sharedHome(solo, []);
    await task(solo, alone, "Only mine");
    expect((await req(app, "POST", "/api/me/delete", solo.headers, { password: "correct-horse-1" })).status).toBe(200);
    expect(await db.select().from(schema.organization).where(eq(schema.organization.id, alone))).toHaveLength(0);
    expect(busy).toBeTruthy();
  });

  it("works after leaving a shared workspace you added things to", async () => {
    const owner = await signUpWithWorkspace(app, `del-lo-${uniq()}@example.com`);
    const left = await signUpWithWorkspace(app, `del-lm-${uniq()}@example.com`);
    const home = await sharedHome(owner, [left]);
    await task(left, home, "Added then left");
    await db
      .delete(schema.member)
      .where(and(eq(schema.member.organizationId, home), eq(schema.member.userId, left.userId)));
    expect((await req(app, "POST", "/api/me/delete", left.headers, { password: "correct-horse-1" })).status).toBe(200);
    const [kept] = await db.select().from(schema.tasks).where(eq(schema.tasks.workspaceId, home));
    expect(kept?.createdBy).toBe(owner.userId);
  });
});

describe("change password", () => {
  it("replaces this device's session, so its push subscription has to be registered again", async () => {
    const u = await signUpWithWorkspace(app, `cp-${uniq()}@example.com`);
    const sub = {
      endpoint: `https://fcm.googleapis.com/fcm/send/${uniq()}`,
      keys: { p256dh: "fake-p256dh-for-tests", auth: "fake-auth-for-tests" },
      label: "Chrome on macOS",
    };
    expect((await req(app, "POST", "/api/notifications/push/subscribe", u.headers, sub)).status).toBe(201);
    const r = await req(app, "POST", "/api/auth/change-password", u.headers, {
      currentPassword: "correct-horse-1",
      newPassword: "battery-staple-2",
      revokeOtherSessions: true,
    });
    expect(r.status).toBe(200);
    const cookie = r.headers.get("set-cookie")?.split(";")[0];
    expect(cookie).toBeTruthy();
    const fresh = { ...u.headers, cookie: cookie! };
    expect(
      await db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, u.userId)),
    ).toHaveLength(0);
    // What the web app does next (resyncPush): register the same browser again on the new session.
    expect((await req(app, "POST", "/api/notifications/push/subscribe", fresh, sub)).status).toBe(201);
    expect(
      await db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, u.userId)),
    ).toHaveLength(1);
  });
});
