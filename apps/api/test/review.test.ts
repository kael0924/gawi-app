import { schema } from "@gawi/db";
import { afterAll, describe, expect, it } from "vitest";
import { addDays } from "../src/lib/dates.ts";
import { dailyChange, habitStats, measureChange, monthsIn, verdict } from "../src/modules/review/logic.ts";
import { habitSince } from "../src/modules/review/service.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;

describe("review logic", () => {
  it("judges change by the goal's direction, with Same under 1% and No data on a missing side", () => {
    expect(verdict(110, 90, "down")).toMatchObject({ change: -20, verdict: "good" });
    expect(verdict(100, 120, "down").verdict).toBe("worse");
    expect(verdict(1000, 1005, "up").verdict).toBe("same");
    expect(verdict(null, 5, "up")).toEqual({ change: null, pct: null, verdict: "nodata" });
    expect(verdict(0, 3, "up")).toMatchObject({ pct: null, verdict: "good" });
  });

  it("starts measures from where you stood going in, and never overlaps week windows", () => {
    const w = new Map([
      ["2025-12-05", 95],
      ["2025-12-20", 93],
    ]);
    expect(measureChange(w, 97, "2025-12-01", "2025-12-31", "down")).toMatchObject({
      start: 97,
      end: 93,
      verdict: "good",
    });
    expect(measureChange(new Map([["2025-12-05", 95]]), null, "2025-12-01", "2025-12-31", "down")!.verdict).toBe(
      "nodata",
    );
    // An entry after the period is ignored.
    w.set("2026-01-02", 80);
    expect(measureChange(w, null, "2025-12-01", "2025-12-31", "down")!.end).toBe(93);

    const water = new Map<string, number>();
    for (let i = 0; i < 10; i++) water.set(addDays("2025-01-01", i), 1000 + i * 100);
    expect(dailyChange(water, "2025-01-01", "2025-12-31", "up")).toMatchObject({
      average: 1450,
      start: null,
      verdict: "nodata",
    });
    for (let i = 10; i < 14; i++) water.set(addDays("2025-01-01", i), 3000);
    expect(dailyChange(water, "2025-01-01", "2025-12-31", "up")).toMatchObject({ start: 1300, verdict: "good" });
  });

  it("counts calendar months so February and January compare fairly", () => {
    expect(monthsIn("2025-01-01", "2025-01-31")).toBe(1);
    expect(monthsIn("2025-02-01", "2025-02-28")).toBe(1);
    expect(monthsIn("2025-01-01", "2025-12-31")).toBe(12);
    expect(monthsIn("2025-01-16", "2025-02-14")).toBeCloseTo(16 / 31 + 14 / 28);
  });

  it("counts a habit from its first logged day when history was back-filled", () => {
    const made = new Date("2026-03-10T09:00:00Z");
    expect(habitSince(made, new Map([["2026-03-12", 1]]))).toBe("2026-03-10");
    expect(
      habitSince(
        made,
        new Map([
          ["2026-03-12", 1],
          ["2026-02-20", 1],
        ]),
      ),
    ).toBe("2026-02-20");
  });

  it("counts habit days only when scheduled", () => {
    const v = new Map([
      ["2025-12-01", 1], // Mon
      ["2025-12-03", 1], // Wed
      ["2025-12-05", 1], // Fri
    ]);
    expect(habitStats({ schedule: "days", days: [1, 3, 5] }, v, "2025-12-01", "2025-12-07")).toMatchObject({
      kept: 3,
      scheduled: 3,
      pct: 100,
      longest: 3,
    });
    expect(habitStats({ schedule: "daily", days: [] }, v, "2025-12-01", "2025-12-07")).toMatchObject({
      kept: 3,
      scheduled: 7,
      longest: 1,
    });
  });
});

type Review = {
  ready: boolean;
  daysLogged?: number;
  finished: boolean;
  headlines: { key: string; label: string; start: number | null; end: number; verdict: string | null }[];
  trackers: {
    name: string;
    start: number | null;
    end: number | null;
    verdict: string;
    bestMonth: { month: string } | null;
  }[];
  skills: { name: string; start: number; end: number }[];
  habits: { name: string; kept: number; scheduled: number; longest: number }[];
  money: { income: number; spent: number; rate: number | null; categories: { name: string; spent: number }[] };
  tasks: { completed: number; by: string; busiest: { key: string; n: number } | null };
  mood: { entries: number; counts: number[] } | null;
  game: { xp: number; badges: { key: string }[] };
};
type Compare = {
  rows: { key: string; label: string; hint: string; a: number | null; b: number | null; verdict: string }[];
};

describe("review", () => {
  it("reviews a finished year and compares two months", async () => {
    const u = await signUpWithWorkspace(app, `rv-${uniq()}`);
    const ws = u.personalId;
    const tenant = { workspaceId: ws, createdBy: u.userId };
    await db.insert(schema.xpEvents).values(
      Array.from({ length: 20 }, (_, i) => ({
        userId: u.userId,
        amount: 5,
        sourceType: "seed",
        sourceId: `s${i}`,
        localDate: addDays("2025-06-01", i),
      })),
    );
    const [weight, water, coding, stretch] = await db
      .insert(schema.trackerDefinitions)
      .values([
        {
          ...tenant,
          name: "Weight",
          type: "number",
          unit: "kg",
          aggregation: "latest",
          goalValue: 80,
          direction: "decrease",
        },
        { ...tenant, name: "Water", type: "number", unit: "ml", aggregation: "sum", goalValue: 2000 },
        { ...tenant, name: "Coding", type: "rating", aggregation: "latest", goalValue: 10, category: "skill" },
        {
          ...tenant,
          name: "Stretch",
          type: "yes_no",
          aggregation: "sum",
          goalValue: 1,
          createdAt: new Date("2025-12-01T00:00:00Z"),
        },
      ])
      .returning();
    const entry = (t: { id: string }, localDate: string, value: number) => ({
      ...tenant,
      trackerId: t.id,
      value,
      localDate,
      occurredAt: new Date(`${localDate}T08:00:00Z`),
    });
    await db
      .insert(schema.trackerEntries)
      .values([
        entry(weight!, "2024-12-20", 110),
        entry(weight!, "2025-03-01", 100),
        entry(weight!, "2025-11-30", 90),
        ...Array.from({ length: 14 }, (_, i) => entry(water!, addDays("2025-01-01", i), 1500)),
        ...Array.from({ length: 14 }, (_, i) => entry(water!, addDays("2025-12-01", i), 2500)),
        entry(coding!, "2025-01-10", 3),
        entry(coding!, "2025-12-10", 7),
        ...Array.from({ length: 10 }, (_, i) => entry(stretch!, addDays("2025-12-01", i), 1)),
      ]);
    const [acct] = await db
      .insert(schema.moneyAccounts)
      .values({ ...tenant, name: "Wallet", kind: "cash" })
      .returning();
    const [food] = await db
      .insert(schema.moneyCategories)
      .values({ ...tenant, name: "Food", kind: "expense" })
      .returning();
    const tx = (type: string, amount: number, occurredOn: string, extra = {}) => ({
      ...tenant,
      type,
      amount,
      occurredOn,
      accountId: acct!.id,
      ...extra,
    });
    await db.insert(schema.moneyTransactions).values([
      tx("income", 5_000_000, "2025-01-15"),
      tx("expense", 4_500_000, "2025-01-20", { categoryId: food!.id }),
      tx("income", 5_000_000, "2025-12-15"),
      tx("expense", 3_000_000, "2025-12-20", { categoryId: food!.id }),
      tx("expense", 9_999_900, "2025-12-21", { source: "debt" }), // a loan to a friend is not spending
    ]);
    await db.insert(schema.tasks).values(
      ["A", "B", "C"].map((t) => ({
        ...tenant,
        title: t,
        status: "done",
        completedAt: new Date("2025-06-10T04:00:00Z"),
      })),
    );
    await db
      .insert(schema.diaryEntries)
      .values([4, 4, 2].map((mood, i) => ({ ...tenant, mood, localDate: addDays("2025-05-01", i) })));

    const r = await json<Review>(req(app, "GET", `/api/w/${ws}/review?from=2025-01-01&to=2025-12-31`, u.headers));
    expect(r.ready).toBe(true);
    expect(r.finished).toBe(true);
    const t = Object.fromEntries(r.trackers.map((x) => [x.name, x]));
    expect(t.Weight).toMatchObject({ start: 110, end: 90, verdict: "good" });
    expect(t.Water).toMatchObject({ start: 1500, end: 2500, verdict: "good", bestMonth: { month: "2025-12" } });
    expect(r.skills).toEqual([expect.objectContaining({ name: "Coding", start: 3, end: 7 })]);
    expect(r.habits).toEqual([expect.objectContaining({ name: "Stretch", kept: 10, scheduled: 31, longest: 10 })]);
    expect(r.money).toMatchObject({ income: 10_000_000, spent: 7_500_000, rate: 25 });
    expect(r.money.categories).toEqual([{ name: "Food", spent: 7_500_000 }]);
    expect(r.tasks).toMatchObject({ completed: 3, by: "month", busiest: { key: "2025-06", n: 3 } });
    expect(r.mood).toMatchObject({ entries: 3, counts: [0, 1, 0, 2, 0] });
    expect(r.game.xp).toBe(100);
    expect(r.game.badges.map((b) => b.key)).toContain("first-xp");
    const keys = r.headlines.map((h) => h.key);
    expect(keys).toContain("savings-rate");
    expect(keys).toContain(`tracker:${weight!.id}`);
    expect(keys.at(-1)).toBe("longest-habit");
    expect(r.headlines.find((h) => h.key === "savings-rate")).toMatchObject({ start: 10, end: 40, verdict: "good" });

    const c = await json<Compare>(
      req(app, "GET", `/api/w/${ws}/review/compare?a=2025-01-01..2025-01-31&b=2025-12-01..2025-12-31`, u.headers),
    );
    const row = Object.fromEntries(c.rows.map((x) => [x.key, x]));
    expect(row[`tracker:${water!.id}`]).toMatchObject({ a: 1500, b: 2500, verdict: "good" });
    // Nothing logged in either month: not listed rather than compared with zero.
    expect(row[`tracker:${weight!.id}`]).toBeUndefined();
    const q = await json<Compare>(
      req(app, "GET", `/api/w/${ws}/review/compare?a=2025-02-01..2025-03-31&b=2025-12-01..2025-12-31`, u.headers),
    );
    expect(q.rows.find((x) => x.key === `tracker:${weight!.id}`)).toMatchObject({ a: 100, b: null, verdict: "nodata" });
    expect(row.spending!.verdict).toBe("good");
    expect(row["savings-rate"]).toMatchObject({ a: 10, b: 40, verdict: "good" });
    expect(row.mood).toMatchObject({ a: null, b: null, verdict: "nodata" });
    // Equal-length months: totals. Full January and February with the same money: Same, per calendar month.
    expect(row.tasks!.label).toBe("Tasks completed");
    expect(c.rows.find((x) => x.key === "xp")).toMatchObject({ a: 0, b: 0 });
    const feb = await json<Compare>(
      req(app, "GET", `/api/w/${ws}/review/compare?a=2025-06-01..2025-06-30&b=2025-06-01..2025-06-20`, u.headers),
    );
    // Different lengths: counts become weekly rates (20 XP days × 5 = 100 XP in June 1-20).
    const xpRow = feb.rows.find((x) => x.key === "xp")!;
    expect(xpRow.hint).toBe("a week");
    expect(xpRow.a).toBeCloseTo(100 / (30 / 7), 1);
    expect(xpRow.b).toBeCloseTo(100 / (20 / 7), 1);
  });

  it("leaves the month in progress out of the savings rate change", async () => {
    const u = await signUpWithWorkspace(app, `rvm-${uniq()}`);
    const ws = u.personalId;
    const tenant = { workspaceId: ws, createdBy: u.userId };
    const me = await json<{ user: { timezone: string } }>(req(app, "GET", "/api/me", u.headers));
    const today = new Date().toLocaleDateString("en-CA", { timeZone: me.user.timezone });
    const monthStart = (back: number) => {
      const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() - back);
      return d.toISOString().slice(0, 10);
    };
    await db.insert(schema.xpEvents).values(
      Array.from({ length: 14 }, (_, i) => ({
        userId: u.userId,
        amount: 5,
        sourceType: "seed",
        sourceId: `m${i}`,
        localDate: addDays(monthStart(2), i),
      })),
    );
    const [acct] = await db
      .insert(schema.moneyAccounts)
      .values({ ...tenant, name: "Wallet", kind: "cash" })
      .returning();
    const tx = (type: string, amount: number, occurredOn: string) => ({
      ...tenant,
      type,
      amount,
      occurredOn,
      accountId: acct!.id,
    });
    await db.insert(schema.moneyTransactions).values([
      tx("income", 100_000, monthStart(2)),
      tx("expense", 90_000, monthStart(2)),
      tx("income", 100_000, monthStart(1)),
      tx("expense", 60_000, monthStart(1)),
      // This month so far: half the income is in, most of the spending already.
      tx("income", 50_000, monthStart(0)),
      tx("expense", 90_000, monthStart(0)),
    ]);
    const r = await json<Review & { money: { rateChange: { start: number; end: number } | null } }>(
      req(app, "GET", `/api/w/${ws}/review?from=${monthStart(2)}&to=${today}`, u.headers),
    );
    expect(r.money.rateChange).toMatchObject({ start: 10, end: 40, verdict: "good" });
  });

  it("waits for 14 logged days, keeps shared workspaces to shared areas, and checks ranges", async () => {
    const fresh = await signUpWithWorkspace(app, `rvn-${uniq()}`);
    const nr = await json<Review>(
      req(app, "GET", `/api/w/${fresh.personalId}/review?from=2025-01-01&to=2025-12-31`, fresh.headers),
    );
    expect(nr).toMatchObject({ ready: false, daysLogged: 0, needed: 14 });

    const owner = await signUpWithWorkspace(app, `rvs-${uniq()}`);
    await db.insert(schema.xpEvents).values(
      Array.from({ length: 14 }, (_, i) => ({
        userId: owner.userId,
        amount: 5,
        sourceType: "seed",
        sourceId: `s${i}`,
        localDate: addDays("2025-03-01", i),
      })),
    );
    const org = await json<{ id: string }>(
      req(app, "POST", "/api/auth/organization/create", owner.headers, { name: "Home", slug: `home-r-${Date.now()}` }),
    );
    const shared = await json<Review>(
      req(app, "GET", `/api/w/${org.id}/review?from=2025-01-01&to=2025-12-31`, owner.headers),
    );
    expect(shared.ready).toBe(true);
    expect(shared.trackers).toEqual([]);
    expect(shared.mood).toBeNull();
    const outsider = await signUpWithWorkspace(app, `rvo-${uniq()}`);
    expect(
      (await req(app, "GET", `/api/w/${org.id}/review?from=2025-01-01&to=2025-12-31`, outsider.headers)).status,
    ).toBe(404);

    const base = `/api/w/${owner.personalId}/review`;
    expect((await req(app, "GET", `${base}?from=2024-01-01&to=2025-06-01`, owner.headers)).status).toBe(400);
    expect((await req(app, "GET", `${base}?from=2025-02-01&to=2025-01-01`, owner.headers)).status).toBe(400);
    expect((await req(app, "GET", `${base}?from=2199-01-01&to=2199-02-01`, owner.headers)).status).toBe(400);
    expect((await req(app, "GET", `${base}/compare?a=2025&b=2025-01-01..2025-01-31`, owner.headers)).status).toBe(400);
  });
});
