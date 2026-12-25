import { eq, schema } from "@gawi/db";
import { afterAll, describe, expect, it } from "vitest";
import { addDays, todayIn } from "../src/lib/dates.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;
const today = todayIn("Asia/Manila");

type Page = {
  year: number;
  years: number[];
  player: { level: number; totalXp: number; streak: number; longestStreak: number };
  stats: { yearXp: number; activeDays: number; bestDay: { date: string; xp: number } | null };
  history: { date: string; xp: number }[];
  activity: { date: string; xp: number; level: number }[];
  badges: { key: string; earnedOn: string | null; value: number; target: number }[];
};

describe("progress", () => {
  it("builds the activity grid, history, stats and badges from the XP ledger", async () => {
    const u = await signUpWithWorkspace(app, `pg-${uniq()}`);
    const ev = (localDate: string, sourceType: string, amount: number, i = 0) => ({
      userId: u.userId,
      amount,
      sourceType,
      sourceId: `${sourceType}-${localDate}-${i}`,
      localDate,
    });
    const rows = [];
    // A 31-day run that ended 40 days ago, then a 3-day run ending today.
    for (let i = 0; i < 31; i++) rows.push(ev(addDays(today, -70 + i), "tracker_entry", 5));
    for (let i = 0; i < 3; i++) rows.push(ev(addDays(today, -i), "task_done", 10));
    rows.push(ev(addDays(today, -1), "goal_done", 750), ev(addDays(today, -1), "goal_step", 20));
    await db.insert(schema.xpEvents).values(rows);

    const p = await json<Page>(req(app, "GET", "/api/progress/page", u.headers));
    expect(p.player.streak).toBe(3);
    expect(p.player.longestStreak).toBe(31);
    expect(p.player.totalXp).toBe(31 * 5 + 30 + 770);
    expect(p.history).toHaveLength(14);
    expect(p.history.at(-1)).toEqual({ date: today, xp: 10 });
    expect(p.activity.length).toBeGreaterThanOrEqual(365);
    const yesterday = p.activity.find((d) => d.date === addDays(today, -1));
    if (yesterday) expect(yesterday.level).toBe(4);
    expect(p.activity.find((d) => d.date === today)!.xp).toBe(10);

    const b = Object.fromEntries(p.badges.map((x) => [x.key, x]));
    expect(b["first-xp"]!.earnedOn).toBe(addDays(today, -70));
    expect(b["streak-7"]!.earnedOn).toBe(addDays(today, -64));
    expect(b["streak-30"]!.earnedOn).toBe(addDays(today, -41));
    expect(b["streak-100"]).toMatchObject({ earnedOn: null, value: 3, target: 100 });
    expect(b["big-goal"]!.earnedOn).toBe(addDays(today, -1));
    expect(b["goal-done"]!.earnedOn).toBe(addDays(today, -1));
    expect(b["level-5"]!.earnedOn).toBe(addDays(today, -1));
    expect(b["tasks-100"]).toMatchObject({ earnedOn: null, value: 3 });

    // Kept once earned, even when the XP behind it is taken back.
    await db.delete(schema.xpEvents).where(eqUser(u.userId));
    const after = await json<Page>(req(app, "GET", "/api/progress/page", u.headers));
    const kept = Object.fromEntries(after.badges.map((x) => [x.key, x]));
    expect(kept["big-goal"]!.earnedOn).toBe(addDays(today, -1));
    expect(kept["big-goal"]!.value).toBe(1);
    expect(after.player.totalXp).toBe(0);
  });

  it("switches year, checks input and needs a session", async () => {
    const u = await signUpWithWorkspace(app, `pgy-${uniq()}`);
    const y = Number(today.slice(0, 4)) - 1;
    const p = await json<Page>(req(app, "GET", `/api/progress/page?year=${y}`, u.headers));
    expect(p.year).toBe(y);
    expect(p.activity[0]!.date).toBe(`${y}-01-01`);
    expect(p.activity.every((d) => d.level === 0)).toBe(true);
    expect(p.years).toContain(y);
    expect((await req(app, "GET", "/api/progress/page?year=abc", u.headers)).status).toBe(400);
    expect((await req(app, "GET", "/api/progress/page", {})).status).toBe(401);
  });
});

const eqUser = (id: string) => eq(schema.xpEvents.userId, id);
