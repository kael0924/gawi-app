import { eq, schema } from "@gawi/db";
import { afterAll, describe, expect, it } from "vitest";
import { snippet } from "../src/modules/search/service.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const para = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
type Group<T> = { items: T[]; total: number };
type Result = {
  tasks: Group<{ title: string; done: boolean }>;
  notes: Group<{ title: string; snippet: string }>;
  diary: Group<{ date: string; snippet: string }> | null;
  money: Group<{ payee: string | null; amount: number; type: string }>;
};

describe("search", () => {
  it("finds tasks, notes, diary and money in one call, four of each with a total", async () => {
    const u = await signUpWithWorkspace(app, `se-${uniq()}@example.com`);
    const w = `/api/w/${u.personalId}`;
    for (const title of ["Call Lola", "Lola's cake", "Lola's gift", "Lola flowers", "Lola card"])
      await req(app, "POST", `${w}/tasks`, u.headers, { title });
    await req(app, "POST", `${w}/tasks`, u.headers, { title: "Unrelated" });
    await req(app, "POST", `${w}/notes`, u.headers, {
      title: "Gift ideas",
      content: para("A long note that rambles for a while before it says a photo book for Lola would be lovely."),
    });
    await req(app, "PUT", `${w}/diary/2026-12-19`, u.headers, { content: para("Visited Lola after work.") });
    const acct = (await (
      await req(app, "POST", `${w}/money/accounts`, u.headers, { name: "Cash", kind: "cash" })
    ).json()) as { id: string };
    await req(app, "POST", `${w}/money/transactions`, u.headers, {
      type: "expense",
      amount: 125000,
      accountId: acct.id,
      payee: "Cake for Lola",
    });

    const r = await req(app, "GET", `${w}/search?q=lola`, u.headers);
    expect(r.status).toBe(200);
    const s = (await r.json()) as Result;
    expect(s.tasks.total).toBe(5);
    expect(s.tasks.items).toHaveLength(4);
    expect(s.notes.items[0]).toMatchObject({ title: "Gift ideas" });
    expect(s.notes.items[0]!.snippet).toContain("Lola");
    expect(s.diary?.items[0]).toMatchObject({ date: "2026-12-19" });
    expect(s.money.items[0]).toMatchObject({ payee: "Cake for Lola", amount: 125000, type: "expense" });

    const none = (await (await req(app, "GET", `${w}/search?q=zzqx`, u.headers)).json()) as Result;
    expect([none.tasks.total, none.notes.total, none.diary?.total, none.money.total]).toEqual([0, 0, 0, 0]);
    // Wildcards are plain text, not patterns.
    const pct = (await (await req(app, "GET", `${w}/search?q=%25`, u.headers)).json()) as Result;
    expect(pct.tasks.total).toBe(0);
    for (const q of ["", "%20%20", "x".repeat(101)])
      expect((await req(app, "GET", `${w}/search?q=${q}`, u.headers)).status).toBe(400);
  });

  it("stays inside the workspace, and leaves diary out of shared workspaces", async () => {
    const a = await signUpWithWorkspace(app, `sa-${uniq()}@example.com`);
    const b = await signUpWithWorkspace(app, `sb-${uniq()}@example.com`);
    await req(app, "POST", `/api/w/${a.personalId}/tasks`, a.headers, { title: "Secret plan" });
    expect((await req(app, "GET", `/api/w/${a.personalId}/search?q=secret`, b.headers)).status).toBe(404);
    const theirs = (await (
      await req(app, "GET", `/api/w/${b.personalId}/search?q=secret`, b.headers)
    ).json()) as Result;
    expect(theirs.tasks.total).toBe(0);
    expect((await req(app, "GET", `/api/w/${a.personalId}/search?q=secret`, {})).status).toBe(401);

    await db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, a.userId));
    const ws = (await (
      await req(app, "POST", "/api/auth/organization/create", a.headers, { name: "Home", slug: `home-${uniq()}` })
    ).json()) as { id: string };
    const shared = (await (await req(app, "GET", `/api/w/${ws.id}/search?q=secret`, a.headers)).json()) as Result;
    expect(shared.diary).toBeNull();
    expect(shared.tasks.total).toBe(0);
  });
});

describe("snippet", () => {
  it("shows the text around the match", () => {
    const long = `${"word ".repeat(40)}photo book for Lola ${"more ".repeat(40)}`;
    const s = snippet(long, "lola");
    expect(s.startsWith("…")).toBe(true);
    expect(s.endsWith("…")).toBe(true);
    expect(s).toContain("Lola");
    expect(snippet("Short line", "lola")).toBe("Short line");
    expect(snippet("", "x")).toBe("");
  });
});
