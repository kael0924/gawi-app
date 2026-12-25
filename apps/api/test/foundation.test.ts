import { afterAll, describe, expect, it } from "vitest";
import { setupApp, signUp } from "./helpers.ts";

type Me = { user: Record<string, unknown>; workspaces: { id: string; name: string; kind: string; role: string }[] };

const { db, app } = setupApp();
afterAll(() => db.$pool.end());

describe("foundation", () => {
  it("health check responds", async () => {
    const res = await app.request("/api/health");
    expect(await res.json()).toEqual({ ok: true });
  });

  it("rejects /api/me without a session", async () => {
    const res = await app.request("/api/me");
    expect(res.status).toBe(401);
  });

  it("signup creates exactly one personal workspace owned by the user", async () => {
    const { headers } = await signUp(app, "mika@example.com", "Mika Santos");
    const res = await app.request("/api/me", { headers });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Me;
    expect(body.user).toMatchObject({ name: "Mika Santos", email: "mika@example.com", timezone: "Asia/Manila" });
    expect(body.workspaces).toHaveLength(1);
    expect(body.workspaces[0]).toMatchObject({ name: "Personal", kind: "personal", role: "owner" });
  });

  it("keeps users' workspaces separate", async () => {
    const a = await signUp(app, "paolo@example.com", "Paolo Cruz");
    const b = await signUp(app, "ana@example.com", "Ana Reyes");
    const wa = ((await (await app.request("/api/me", { headers: a.headers })).json()) as Me).workspaces;
    const wb = ((await (await app.request("/api/me", { headers: b.headers })).json()) as Me).workspaces;
    expect(wa[0]?.id).not.toBe(wb[0]?.id);
  });
});
