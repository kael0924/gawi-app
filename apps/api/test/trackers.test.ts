import { PRESETS } from "@gawi/validation";
import { afterAll, describe, expect, it } from "vitest";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());

describe("trackers", () => {
  it("edits an entry: value, note, day; the daily goal follows and other workspaces can't touch it", async () => {
    const u = await signUpWithWorkspace(app, `trk-edit-${Date.now()}@example.com`);
    const base = `/api/w/${u.personalId}/trackers`;
    const water = (await (await req(app, "POST", base, u.headers, PRESETS.water)).json()) as { id: string };
    type R = { entry: { id: string; value: number; note: string | null; localDate: string }; xp: number };
    const e = (await (await req(app, "POST", `${base}/${water.id}/entries`, u.headers, { value: 300 })).json()) as R;
    // Typed 300 instead of 3000: fixing it meets today's goal.
    const fixed = (await (
      await req(app, "PATCH", `${base}/entries/${e.entry.id}`, u.headers, { value: 3000, note: "Big bottle" })
    ).json()) as R;
    expect(fixed.entry).toMatchObject({ value: 3000, note: "Big bottle" });
    expect(fixed.xp).toBe(20);
    // Moved to yesterday: today's goal XP goes back.
    const y = new Date(Date.now() - 86_400_000).toISOString();
    const moved = (await (
      await req(app, "PATCH", `${base}/entries/${e.entry.id}`, u.headers, { occurredAt: y })
    ).json()) as R;
    expect(moved.xp).toBe(-20);
    expect(moved.entry.localDate).not.toBe(fixed.entry.localDate);
    const future = new Date(Date.now() + 3 * 86_400_000).toISOString();
    expect((await req(app, "PATCH", `${base}/entries/${e.entry.id}`, u.headers, { occurredAt: future })).status).toBe(
      400,
    );
    const other = await signUpWithWorkspace(app, `trk-edit-x-${Date.now()}@example.com`);
    expect(
      (
        await req(app, "PATCH", `/api/w/${other.personalId}/trackers/entries/${e.entry.id}`, other.headers, {
          value: 1,
        })
      ).status,
    ).toBe(404);
  });

  it("creates a preset, logs entries, awards and takes back XP", async () => {
    const u = await signUpWithWorkspace(app, "trk-owner@example.com");
    const base = `/api/w/${u.personalId}/trackers`;
    const created = await req(app, "POST", base, u.headers, PRESETS.water);
    expect(created.status).toBe(201);
    const water = (await created.json()) as { id: string };

    const e1 = (await (await req(app, "POST", `${base}/${water.id}/entries`, u.headers, { value: 2500 })).json()) as {
      entry: { id: string };
      xp: number;
      progress: { totalXp: number; streak: number };
    };
    expect(e1.xp).toBe(5);
    const e2 = (await (await req(app, "POST", `${base}/${water.id}/entries`, u.headers, { value: 500 })).json()) as {
      entry: { id: string };
      xp: number;
      progress: { totalXp: number };
    };
    expect(e2.xp).toBe(25); // +5 log +20 daily goal (3000 ml)
    expect(e2.progress.totalXp).toBe(30);

    const list = (await (await req(app, "GET", base, u.headers)).json()) as {
      today: number;
      goalMet: boolean;
      streak: number;
    }[];
    expect(list[0]).toMatchObject({ today: 3000, goalMet: true, streak: 1 });

    // Undo the second entry: goal no longer met, both its +5 and the +20 come back off.
    const undo = (await (await req(app, "DELETE", `${base}/entries/${e2.entry.id}`, u.headers)).json()) as {
      xp: number;
      progress: { totalXp: number };
    };
    expect(undo.xp).toBe(-25);
    expect(undo.progress.totalXp).toBe(5);
  });

  it("gives no XP for back-filled days but still records them", async () => {
    const u = await signUpWithWorkspace(app, "trk-backfill@example.com");
    const base = `/api/w/${u.personalId}/trackers`;
    const w = (await (await req(app, "POST", base, u.headers, PRESETS.weight)).json()) as { id: string };
    const old = await req(app, "POST", `${base}/${w.id}/entries`, u.headers, {
      value: 110,
      occurredAt: "2026-01-05T08:00:00+08:00",
    });
    expect(((await old.json()) as { xp: number }).xp).toBe(0);
    await req(app, "POST", `${base}/${w.id}/entries`, u.headers, { value: 90 });
    const detail = (await (await req(app, "GET", `${base}/${w.id}`, u.headers)).json()) as {
      comparison: { baseline: { value: number }; current: { value: number }; good: boolean };
    };
    expect(detail.comparison).toMatchObject({ baseline: { value: 110 }, current: { value: 90 }, good: true });
  });

  it("keeps trackers inside their workspace", async () => {
    const a = await signUpWithWorkspace(app, "trk-a@example.com");
    const b = await signUpWithWorkspace(app, "trk-b@example.com");
    const t = (await (await req(app, "POST", `/api/w/${a.personalId}/trackers`, a.headers, PRESETS.sleep)).json()) as {
      id: string;
    };
    // B can't reach A's workspace at all.
    expect((await req(app, "GET", `/api/w/${a.personalId}/trackers`, b.headers)).status).toBe(404);
    // B can't use A's tracker id through B's own workspace either.
    expect((await req(app, "GET", `/api/w/${b.personalId}/trackers/${t.id}`, b.headers)).status).toBe(404);
    expect(
      (await req(app, "POST", `/api/w/${b.personalId}/trackers/${t.id}/entries`, b.headers, { value: 1 })).status,
    ).toBe(404);
    expect((await req(app, "DELETE", `/api/w/${b.personalId}/trackers/${t.id}`, b.headers)).status).toBe(404);
  });

  it("refuses trackers in a shared workspace", async () => {
    const u = await signUpWithWorkspace(app, "trk-shared@example.com");
    const org = (await (
      await req(app, "POST", "/api/auth/organization/create", u.headers, { name: "Home", slug: "home-trk" })
    ).json()) as {
      id: string;
    };
    expect((await req(app, "GET", `/api/w/${org.id}/trackers`, u.headers)).status).toBe(403);
  });

  it("validates input in plain words", async () => {
    const u = await signUpWithWorkspace(app, "trk-valid@example.com");
    const r = await req(app, "POST", `/api/w/${u.personalId}/trackers`, u.headers, {
      ...PRESETS.skill,
      name: "Coding",
      goalValue: 12,
    });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { error: string }).error).toMatch(/10/);
  });
});

describe("tracker detail limits", () => {
  it("rejects huge or backwards ranges", async () => {
    const u = await signUpWithWorkspace(app, "trk-range@example.com");
    const base = `/api/w/${u.personalId}/trackers`;
    const t = (await (await req(app, "POST", base, u.headers, PRESETS.water)).json()) as { id: string };
    expect((await req(app, "GET", `${base}/${t.id}?from=1900-01-01&to=2100-01-01`, u.headers)).status).toBe(400);
    expect((await req(app, "GET", `${base}/${t.id}?from=2026-12-25&to=2026-01-01`, u.headers)).status).toBe(400);
    expect((await req(app, "GET", `${base}/${t.id}?from=2026-02-30`, u.headers)).status).toBe(400);
    expect((await req(app, "GET", `${base}/${t.id}?days=5000`, u.headers)).status).toBe(400);
  });
  it("stores only a real timezone at sign-up", async () => {
    const r = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3000" },
      body: JSON.stringify({
        email: "tz-bad@example.com",
        password: "correct-horse-1",
        name: "Tz",
        timezone: "x".repeat(500),
      }),
    });
    expect(r.status).toBe(200);
    const { eq, schema } = await import("@gawi/db");
    const [row] = await db
      .select({ tz: schema.user.timezone })
      .from(schema.user)
      .where(eq(schema.user.email, "tz-bad@example.com"));
    expect(row?.tz).toBe("Asia/Manila");
  });
});
