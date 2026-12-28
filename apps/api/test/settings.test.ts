import { eq, schema } from "@gawi/db";
import { afterAll, describe, expect, it } from "vitest";
import { todayIn } from "../src/lib/dates.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;
type Me = {
  user: { name: string; timezone: string };
  preferences: { theme: string; showXp: boolean; celebrations: boolean };
};

describe("preferences", () => {
  it("are per person, partial and strict", async () => {
    const a = await signUpWithWorkspace(app, `st-${uniq()}@example.com`);
    const b = await signUpWithWorkspace(app, `st-${uniq()}@example.com`);
    expect((await json<Me>(req(app, "GET", "/api/me", a.headers))).preferences).toEqual({
      theme: "system",
      showXp: true,
      celebrations: true,
      notesAutoLock: "5m",
      diaryLock: false,
      aiAssist: false,
      hiddenModules: [],
      onboarded: false,
    });
    const r = await json<Me["preferences"]>(
      req(app, "PATCH", "/api/me/preferences", a.headers, { theme: "dark", showXp: false }),
    );
    expect(r).toEqual({
      theme: "dark",
      showXp: false,
      celebrations: true,
      notesAutoLock: "5m",
      diaryLock: false,
      aiAssist: false,
      hiddenModules: [],
      onboarded: false,
    });
    await req(app, "PATCH", "/api/me/preferences", a.headers, { celebrations: false });
    expect((await json<Me>(req(app, "GET", "/api/me", a.headers))).preferences).toEqual({
      theme: "dark",
      showXp: false,
      celebrations: false,
      notesAutoLock: "5m",
      diaryLock: false,
      aiAssist: false,
      hiddenModules: [],
      onboarded: false,
    });
    // Onboarding saves the modules to hide and marks itself done; it can't be un-done from the client.
    const o = await json<Me["preferences"]>(
      req(app, "PATCH", "/api/me/preferences", a.headers, {
        hiddenModules: ["food", "diary", "food"],
        onboarded: true,
      }),
    );
    expect(o).toMatchObject({ hiddenModules: ["food", "diary"], onboarded: true });
    expect((await json<Me>(req(app, "GET", "/api/me", b.headers))).preferences.theme).toBe("system");
    for (const bad of [
      { theme: "purple" },
      { accent: "#f0f" },
      {},
      { showXp: "yes" },
      { onboarded: false },
      { hiddenModules: ["today"] },
    ])
      expect((await req(app, "PATCH", "/api/me/preferences", a.headers, bad)).status, JSON.stringify(bad)).toBe(400);
  });
});

describe("profile", () => {
  it("changes name and timezone, and today follows the new timezone at once", async () => {
    const u = await signUpWithWorkspace(app, `st-${uniq()}@example.com`);
    const tz = "Pacific/Kiritimati"; // UTC+14: usually a different date from Manila
    const r = await req(app, "PATCH", "/api/me", u.headers, { name: "  Mika S.  ", timezone: tz });
    expect(r.status).toBe(200);
    const me = await json<Me>(req(app, "GET", "/api/me", u.headers));
    expect(me.user).toMatchObject({ name: "Mika S.", timezone: tz });
    const today = await json<{ date: string }>(req(app, "GET", `/api/w/${u.personalId}/today`, u.headers));
    expect(today.date).toBe(todayIn(tz));
    const zones = await json<{ id: string; offset: string }[]>(req(app, "GET", "/api/me/timezones", u.headers));
    expect(zones.find((z) => z.id === "Asia/Manila")?.offset).toBe("UTC+8");

    for (const bad of [{ timezone: "Mars/Olympus" }, { name: "   " }, { name: "x".repeat(61) }, { email: "a@b.co" }])
      expect((await req(app, "PATCH", "/api/me", u.headers, bad)).status, JSON.stringify(bad)).toBe(400);
  });

  it("Better Auth's update-user can't set a photo URL or an oversized name", async () => {
    const u = await signUpWithWorkspace(app, `st-${uniq()}@example.com`);
    const ok = await req(app, "POST", "/api/auth/update-user", u.headers, {
      name: "New Name",
      image: "https://tracker.example/p.gif",
    });
    expect(ok.status).toBe(200);
    const [row] = await db.select().from(schema.user).where(eq(schema.user.id, u.userId));
    expect(row).toMatchObject({ name: "New Name", image: null });
    expect((await req(app, "POST", "/api/auth/update-user", u.headers, { name: "y".repeat(200) })).status).toBe(400);
  });
});

describe("sign-up", () => {
  it("applies the same name and photo rules as update-user", async () => {
    const email = `st-${uniq()}@example.com`;
    const ok = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3000" },
      body: JSON.stringify({
        email,
        password: "correct-horse-1",
        name: "  Spaced  ",
        image: "https://tracker.example/p.gif",
      }),
    });
    expect(ok.status).toBe(200);
    const [row] = await db.select().from(schema.user).where(eq(schema.user.email, email));
    expect(row).toMatchObject({ name: "Spaced", image: null });
    const long = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3000" },
      body: JSON.stringify({ email: `st-${uniq()}@example.com`, password: "correct-horse-1", name: "z".repeat(200) }),
    });
    expect(long.status).toBe(400);
  });
});
