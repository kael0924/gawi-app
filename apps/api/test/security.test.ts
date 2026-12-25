import { describe, expect, it } from "vitest";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app } = setupApp();
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

describe("request protection", () => {
  it("refuses cross-site and non-JSON writes", async () => {
    const u = await signUpWithWorkspace(app, `sec-${uniq()}`);
    const path = `/api/w/${u.personalId}/task-lists`;
    const body = JSON.stringify({ name: "x" });
    const send = (h: Record<string, string>) =>
      app.request(path, {
        method: "POST",
        headers: { cookie: u.cookie, "content-length": String(body.length), ...h },
        body,
      });
    expect((await send({ "content-type": "application/json", "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await send({ "content-type": "application/json", origin: "https://evil.example" })).status).toBe(403);
    expect((await send({ "content-type": "text/plain" })).status).toBe(415);
    expect(
      (
        await send({
          "content-type": "application/json",
          origin: "http://localhost:3000",
          "sec-fetch-site": "same-origin",
        })
      ).status,
    ).toBe(201);
  });

  it("rejects oversized bodies", async () => {
    const u = await signUpWithWorkspace(app, `big-${uniq()}`);
    const body = JSON.stringify({ name: "x".repeat(600 * 1024) });
    const res = await app.request(`/api/w/${u.personalId}/task-lists`, {
      method: "POST",
      headers: { ...u.headers, "content-type": "application/json", "content-length": String(body.length) },
      body,
    });
    expect(res.status).toBe(413);
  });

  it("rate-limits writes per user", async () => {
    process.env.RATE_LIMIT_TEST = "1";
    try {
      const u = await signUpWithWorkspace(app, `rl-${uniq()}`);
      const codes: number[] = [];
      for (let i = 0; i < 7; i++)
        codes.push((await req(app, "POST", `/api/w/${u.personalId}/task-lists`, u.headers, { name: `L${i}` })).status);
      expect(codes.slice(0, 5).every((c) => c === 201)).toBe(true);
      expect(codes.at(-1)).toBe(429);
    } finally {
      delete process.env.RATE_LIMIT_TEST;
    }
  });
});

describe("XP can't be farmed", () => {
  it("delete takes back today's task XP; future repeats earn nothing", async () => {
    const u = await signUpWithWorkspace(app, `xp-${uniq()}`);
    const base = `/api/w/${u.personalId}/tasks`;
    const progress = async () =>
      ((await (await req(app, "GET", "/api/progress", u.headers)).json()) as { totalXp: number }).totalXp;
    const t = (await (await req(app, "POST", base, u.headers, { title: "Farm" })).json()) as { id: string };
    await req(app, "PATCH", `${base}/${t.id}`, u.headers, { status: "done" });
    expect(await progress()).toBe(10);
    await req(app, "DELETE", `${base}/${t.id}`, u.headers);
    expect(await progress()).toBe(0);

    const r = (await (
      await req(app, "POST", base, u.headers, { title: "Daily", recurrence: "FREQ=DAILY" })
    ).json()) as { id: string };
    const done = (await (await req(app, "PATCH", `${base}/${r.id}`, u.headers, { status: "done" })).json()) as {
      xp: number;
      next: { id: string };
    };
    expect(done.xp).toBe(10);
    const ahead = (await (
      await req(app, "PATCH", `${base}/${done.next.id}`, u.headers, { status: "done" })
    ).json()) as { xp: number };
    expect(ahead.xp).toBe(0);
  });

  it("caps log XP per tracker per day and revokes it when the tracker is deleted", async () => {
    const u = await signUpWithWorkspace(app, `log-${uniq()}`);
    const base = `/api/w/${u.personalId}/trackers`;
    const tr = (await (
      await req(app, "POST", base, u.headers, { name: "Water", type: "number", unit: "ml", aggregation: "sum" })
    ).json()) as {
      id: string;
    };
    let total = 0;
    for (let i = 0; i < 5; i++)
      total += (
        (await (await req(app, "POST", `${base}/${tr.id}/entries`, u.headers, { value: 100 })).json()) as { xp: number }
      ).xp;
    expect(total).toBe(15);
    await req(app, "DELETE", `${base}/${tr.id}`, u.headers);
    const p = (await (await req(app, "GET", "/api/progress", u.headers)).json()) as { totalXp: number };
    expect(p.totalXp).toBe(0);
  });
});

describe("sign-in limit", () => {
  it("slows repeated failures per account and address, without blocking other addresses", async () => {
    process.env.RATE_LIMIT_TEST = "1";
    try {
      const email = `lock-${uniq()}`;
      await signUpWithWorkspace(app, email);
      const codes: number[] = [];
      for (let i = 0; i < 11; i++)
        codes.push(
          (
            await app.request("/api/auth/sign-in/email", {
              method: "POST",
              headers: {
                "content-type": "application/json",
                origin: "http://localhost:3000",
                "x-forwarded-for": "10.0.0.1",
              },
              body: JSON.stringify({ email, password: "wrong-password-1" }),
            })
          ).status,
        );
      expect(codes.slice(0, 10).every((c) => c === 401)).toBe(true);
      expect(codes.at(-1)).toBe(429);
      // The owner on another address can still sign in.
      const owner = await app.request("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": "10.9.9.9" },
        body: JSON.stringify({ email, password: "correct-horse-1" }),
      });
      expect(owner.status).toBe(200);
    } finally {
      delete process.env.RATE_LIMIT_TEST;
    }
  });
});

describe("sign-in body", () => {
  it("only accepts JSON with an email", async () => {
    const send = (type: string, body: string) =>
      app.request("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": type, origin: "http://localhost:3000" },
        body,
      });
    expect((await send("application/x-www-form-urlencoded", "email=a%40example.com&password=x")).status).toBe(415);
    process.env.RATE_LIMIT_TEST = "1";
    try {
      expect((await send("application/json", JSON.stringify({ password: "x" }))).status).toBe(400);
      expect(
        (await send("application/json", JSON.stringify({ email: `${"a".repeat(300)}@x.io`, password: "x" }))).status,
      ).toBe(400);
      expect(
        (await send("application/json", JSON.stringify({ email: `${"a".repeat(9000)}@x.io`, password: "x" }))).status,
      ).toBe(413);
    } finally {
      delete process.env.RATE_LIMIT_TEST;
    }
  });
});

describe("two-step password limit", () => {
  it("counts per signed-in person, so changing the cookie text doesn't reset it", async () => {
    process.env.RATE_LIMIT_TEST = "1";
    try {
      const u = await signUpWithWorkspace(app, `tfl-${uniq()}`);
      const tries = (cookie: string) =>
        req(app, "POST", "/api/auth/two-factor/enable", { ...u.headers, cookie }, { password: "wrong-password-1" });
      expect((await tries(u.headers.cookie!)).status).toBe(400);
      expect((await tries(u.headers.cookie!)).status).toBe(400);
      expect((await tries(u.headers.cookie!)).status).toBe(429);
      // A junk cookie alongside the real one is still the same person.
      expect((await tries(`${u.headers.cookie!}; junk=${uniq()}`)).status).toBe(429);
    } finally {
      delete process.env.RATE_LIMIT_TEST;
    }
  });
});

describe("password oracle", () => {
  it("verify-password is not reachable over HTTP; change-password shares the per-person limit", async () => {
    const u = await signUpWithWorkspace(app, `vp-${uniq()}`);
    expect(
      (await req(app, "POST", "/api/auth/verify-password", u.headers, { password: "wrong-password-1" })).status,
    ).toBe(404);
    process.env.RATE_LIMIT_TEST = "1";
    try {
      const change = () =>
        req(app, "POST", "/api/auth/change-password", u.headers, {
          currentPassword: "wrong-password-1",
          newPassword: "battery-staple-2",
        });
      expect((await change()).status).toBe(400);
      expect(
        (await req(app, "POST", "/api/auth/two-factor/enable", u.headers, { password: "wrong-password-1" })).status,
      ).toBe(400);
      expect((await change()).status).toBe(429);
    } finally {
      delete process.env.RATE_LIMIT_TEST;
    }
  });
});
