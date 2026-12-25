import { schema } from "@gawi/db";
import { afterAll, describe, expect, it } from "vitest";
import { todayIn } from "../src/lib/dates.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;
const today = todayIn("Asia/Manila");

type Today = {
  date: string;
  personal: boolean;
  cards: { name: string; value: number | null; goalValue: number | null; met: boolean; yesterday: number | null }[];
  habits: { name: string; done: boolean }[];
  tasks: { title: string; done: boolean; overdue: boolean }[];
  bills: { name: string }[];
  goals: { title: string; done: number; total: number; next: string | null }[];
  mood: number | null;
  food: { kcal: number; goal: number | null } | null;
  player: { level: number; totalXp: number };
};

describe("today", () => {
  it("brings every module's numbers together in the personal workspace", async () => {
    const u = await signUpWithWorkspace(app, `td-${uniq()}`);
    const w = `/api/w/${u.personalId}`;
    const water = await json<{ id: string }>(
      req(app, "POST", `${w}/trackers`, u.headers, {
        name: "Water",
        type: "number",
        unit: "ml",
        aggregation: "sum",
        goalValue: 2000,
        quickAdd: [250],
      }),
    );
    await req(app, "POST", `${w}/trackers/${water.id}/entries`, u.headers, { value: 750 });
    await req(app, "POST", `${w}/trackers`, u.headers, {
      name: "Stretch",
      type: "yes_no",
      aggregation: "sum",
      goalValue: 1,
    });
    await req(app, "PUT", `${w}/food/settings`, u.headers, {
      calorieGoal: 1800,
      proteinGoal: null,
      carbsGoal: null,
      fatGoal: null,
    });
    await req(app, "POST", `${w}/tasks`, u.headers, { title: "Call the bank", dueDate: today });
    await req(app, "POST", `${w}/tasks`, u.headers, { title: "Not today", dueDate: "2099-01-01" });
    await req(app, "POST", `${w}/money/bills`, u.headers, {
      name: "Internet",
      amount: 169900,
      recurrence: "FREQ=MONTHLY",
      nextDue: today,
    });
    await req(app, "POST", `${w}/goals`, u.headers, {
      title: "Run a 5K",
      why: "Feel fit",
      size: "small",
      dueDate: `${today.slice(0, 4)}-12-31`,
      steps: [{ title: "Run 2K" }, { title: "Run 5K" }],
    });
    await req(app, "PUT", `${w}/diary/${today}`, u.headers, { mood: 4 });

    const late = await json<{ id: string }>(
      req(app, "POST", `${w}/tasks`, u.headers, { title: "Overdue one", dueDate: "2020-01-01" }),
    );
    await req(app, "PATCH", `${w}/tasks/${late.id}`, u.headers, { status: "done" });
    const t = await json<Today>(req(app, "GET", `${w}/today`, u.headers));
    expect(t.personal).toBe(true);
    expect(t.cards.find((c) => c.name === "Water")).toMatchObject({ value: 750, goalValue: 2000, met: false });
    expect(t.habits).toEqual([expect.objectContaining({ name: "Stretch", done: false })]);
    expect(t.tasks.map((x) => x.title)).toEqual(["Call the bank", "Overdue one"]);
    expect(t.tasks[1]).toMatchObject({ done: true, overdue: false });
    expect(t.bills.map((b) => b.name)).toEqual(["Internet"]);
    expect(t.goals[0]).toMatchObject({ title: "Run a 5K", done: 0, total: 2, next: "Run 2K" });
    expect(t.mood).toBe(4);
    expect(t.food).toMatchObject({ kcal: 0, goal: 1800 });
    expect(t.player.totalXp).toBeGreaterThan(0);
  });

  it("shows only shared things in a shared workspace, and nothing to outsiders", async () => {
    const owner = await signUpWithWorkspace(app, `tds-${uniq()}`);
    const org = await json<{ id: string }>(
      req(app, "POST", "/api/auth/organization/create", owner.headers, { name: "Home", slug: `home-t-${Date.now()}` }),
    );
    const member = await signUpWithWorkspace(app, `tdm-${uniq()}`);
    await db
      .insert(schema.member)
      .values({ organizationId: org.id, userId: member.userId, role: "member", createdAt: new Date() });
    await req(app, "POST", `/api/w/${org.id}/tasks`, owner.headers, { title: "Buy rice", dueDate: today });
    const t = await json<Today>(req(app, "GET", `/api/w/${org.id}/today`, member.headers));
    expect(t.personal).toBe(false);
    expect(t.cards).toEqual([]);
    expect(t.habits).toEqual([]);
    expect(t.food).toBeNull();
    expect(t.mood).toBeNull();
    expect(t.tasks.map((x) => x.title)).toEqual(["Buy rice"]);
    const outsider = await signUpWithWorkspace(app, `tdo-${uniq()}`);
    expect((await req(app, "GET", `/api/w/${org.id}/today`, outsider.headers)).status).toBe(404);
  });
});
