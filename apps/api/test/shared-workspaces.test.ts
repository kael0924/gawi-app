import { eq, schema } from "@gawi/db";
import { afterAll, describe, expect, it } from "vitest";
import { outbox } from "../src/lib/mailer.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
type U = Awaited<ReturnType<typeof signUpWithWorkspace>>;
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;
const auth = (u: U, path: string, body: unknown) => req(app, "POST", `/api/auth${path}`, u.headers, body);
const authGet = (u: U, path: string) => req(app, "GET", `/api/auth${path}`, u.headers);
const lastMailTo = (email: string) => [...outbox].reverse().find((m) => m.to === email);

// Only verified accounts can send invites; mark the owner as verified the way the email link would.
const markVerified = (u: U) => db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, u.userId));

async function create(owner: U, name = "Home") {
  await markVerified(owner);
  const r = await auth(owner, "/organization/create", {
    name,
    slug: `home-${uniq()}`,
    logo: "https://tracker.example/x.png",
  });
  expect(r.status).toBe(200);
  return json<{ id: string; name: string; logo: string | null; kind: string }>(r);
}
async function verify(u: U, email: string) {
  expect((await auth(u, "/send-verification-email", { email, callbackURL: "/settings/profile" })).status).toBe(200);
  const link = new URL(lastMailTo(email)!.link!);
  const r = await app.request(link.pathname + link.search, { headers: u.headers });
  expect([200, 302]).toContain(r.status);
}
async function inviteAndJoin(owner: U, ws: string, role: string) {
  const email = `sw-${uniq()}@example.com`;
  const inv = await json<{ id: string }>(
    auth(owner, "/organization/invite-member", { email, role, organizationId: ws }),
  );
  const u = await signUpWithWorkspace(app, email);
  await verify(u, email);
  expect((await auth(u, "/organization/accept-invitation", { invitationId: inv.id })).status).toBe(200);
  return { u, email };
}

describe("welcome email", () => {
  it("sign-up sends one welcome email with a verify link and no name from the form", async () => {
    const email = `sw-${uniq()}@example.com`;
    const u = await signUpWithWorkspace(app, email);
    const mails = outbox.filter((m) => m.to === email);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ kind: "welcome", subject: "Welcome to Gawi" });
    expect(mails[0]!.link).toContain("/api/auth/verify-email?token=");
    expect(mails[0]!.text).toContain(mails[0]!.link!);
    expect(mails[0]!.text).not.toContain("Test User");
    // Asking again later sends the plain verification email, not a second welcome.
    expect((await auth(u, "/send-verification-email", { email, callbackURL: "/today" })).status).toBe(200);
    expect(lastMailTo(email)?.kind).toBe("verify-email");
    // The welcome link verifies the address.
    const link = new URL(mails[0]!.link!);
    expect([200, 302]).toContain((await app.request(link.pathname + link.search, { headers: u.headers })).status);
    const [row] = await db.select().from(schema.user).where(eq(schema.user.email, email));
    expect(row?.emailVerified).toBe(true);
  });
});

describe("shared workspaces", () => {
  it("opening a verification link signs nobody in", async () => {
    const email = `sw-${uniq()}@example.com`;
    const u = await signUpWithWorkspace(app, email);
    expect((await auth(u, "/send-verification-email", { email, callbackURL: "/today" })).status).toBe(200);
    const link = new URL(lastMailTo(email)!.link!);
    const r = await app.request(link.pathname + link.search); // no session: another device
    expect(r.headers.getSetCookie().some((c) => /session_token=[^;]+/.test(c) && !/session_token=;/.test(c))).toBe(
      false,
    );
    const [row] = await db.select().from(schema.user).where(eq(schema.user.email, email));
    expect(row?.emailVerified).toBe(true);
  });

  it("creates with a clean name and no logo; rejects blank or long names", async () => {
    const owner = await signUpWithWorkspace(app, `sw-${uniq()}@example.com`);
    const ws = await create(owner, "  Santos Home  ");
    expect(ws).toMatchObject({ name: "Santos Home", logo: null, kind: "shared" });
    for (const name of ["   ", "x".repeat(61)])
      expect((await auth(owner, "/organization/create", { name, slug: `bad-${uniq()}` })).status).toBe(400);
    expect((await auth(owner, "/organization/update", { organizationId: ws.id, data: { name: "" } })).status).toBe(400);
    expect(
      (await auth(owner, "/organization/update", { organizationId: ws.id, data: { name: "Our Home" } })).status,
    ).toBe(200);
  });

  it("invites by email with a link; the invitee verifies, opens and accepts it", async () => {
    const owner = await signUpWithWorkspace(app, `sw-${uniq()}@example.com`);
    const ws = await create(owner);
    const email = `sw-${uniq()}@example.com`;
    const inv = await json<{ id: string }>(
      auth(owner, "/organization/invite-member", { email, role: "member", organizationId: ws.id }),
    );
    expect(lastMailTo(email)?.link).toBe(`http://localhost:3000/invite/${inv.id}`);

    const stranger = await signUpWithWorkspace(app, `sw-${uniq()}@example.com`);
    expect((await authGet(stranger, `/organization/get-invitation?id=${inv.id}`)).status).toBe(403);

    const invitee = await signUpWithWorkspace(app, email);
    expect((await auth(invitee, "/organization/accept-invitation", { invitationId: inv.id })).status).toBe(403);
    await verify(invitee, email);
    const seen = await json<{ organizationName: string; inviterEmail: string; role: string }>(
      authGet(invitee, `/organization/get-invitation?id=${inv.id}`),
    );
    expect(seen).toMatchObject({ organizationName: "Home", role: "member" });
    expect((await auth(invitee, "/organization/accept-invitation", { invitationId: inv.id })).status).toBe(200);
    const me = await json<{ workspaces: { id: string; role: string }[] }>(req(app, "GET", "/api/me", invitee.headers));
    expect(me.workspaces.find((w) => w.id === ws.id)?.role).toBe("member");
  });

  it("only owners and admins see member emails", async () => {
    const owner = await signUpWithWorkspace(app, `sw-${uniq()}@example.com`);
    const ws = await create(owner);
    const { u: member } = await inviteAndJoin(owner, ws.id, "member");
    type M = { email: string | null; memberId: string; role: string }[];
    const asOwner = await json<M>(req(app, "GET", `/api/w/${ws.id}/members`, owner.headers));
    const asMember = await json<M>(req(app, "GET", `/api/w/${ws.id}/members`, member.headers));
    expect(asOwner.every((m) => m.email && m.memberId)).toBe(true);
    expect(asMember.every((m) => m.email === null)).toBe(true);
    // Better Auth's own member reads would hand out every address; they're off.
    for (const path of [
      `/organization/list-members?organizationId=${ws.id}`,
      `/organization/get-full-organization?organizationId=${ws.id}`,
    ])
      expect((await authGet(member, path)).status).toBe(404);
    expect((await authGet(member, `/organization/list-invitations?organizationId=${ws.id}`)).status).toBe(403);
  });

  it("roles limit who can invite whom; members can leave; the only owner can't", async () => {
    const owner = await signUpWithWorkspace(app, `sw-${uniq()}@example.com`);
    const ws = await create(owner);
    const { u: admin } = await inviteAndJoin(owner, ws.id, "admin");
    const { u: member } = await inviteAndJoin(owner, ws.id, "member");
    const invite = (u: U, role: string) =>
      auth(u, "/organization/invite-member", { email: `sw-${uniq()}@example.com`, role, organizationId: ws.id });
    expect((await invite(admin, "owner")).status).toBe(403);
    expect((await invite(admin, "viewer")).status).toBe(200);
    expect((await invite(member, "viewer")).status).toBe(403);
    expect((await invite(owner, "superuser")).status).toBe(400);

    expect((await auth(member, "/organization/leave", { organizationId: ws.id })).status).toBe(200);
    expect((await req(app, "GET", `/api/w/${ws.id}/members`, member.headers)).status).toBe(404);
    expect((await auth(owner, "/organization/leave", { organizationId: ws.id })).status).toBeGreaterThanOrEqual(400);
  });

  it("the owner can delete it, and its content goes with it", async () => {
    const owner = await signUpWithWorkspace(app, `sw-${uniq()}@example.com`);
    const ws = await create(owner);
    const { u: admin } = await inviteAndJoin(owner, ws.id, "admin");
    await req(app, "POST", `/api/w/${ws.id}/tasks`, owner.headers, { title: "Shared chore" });
    expect((await auth(admin, "/organization/delete", { organizationId: ws.id })).status).toBe(403);
    expect((await auth(owner, "/organization/delete", { organizationId: ws.id })).status).toBe(200);
    expect(await db.select().from(schema.tasks).where(eq(schema.tasks.workspaceId, ws.id))).toHaveLength(0);
  });
});
