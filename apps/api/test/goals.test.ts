import { and, eq, schema, sql } from "@gawi/db";
import { bonusSize, suggestSize } from "@gawi/validation";
import { afterAll, describe, expect, it } from "vitest";
import { addDays, todayIn } from "../src/lib/dates.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const today = todayIn("Asia/Manila");
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;

type Step = { id: string; title: string; done: boolean; auto: boolean; doneBy: { id: string } | null; link: unknown };
type Goal = {
  id: string;
  status: string;
  done: number;
  total: number;
  xpEarned: number;
  bonus: { amount: number; size: string; paidOn: string | null; dueOn: string | null };
  steps: Step[];
  activity?: { on: string; text: string }[];
};
type Res = { goal: Goal; xp: number; progress: { totalXp: number } | null };

const xpOf = async (userId: string, sourceType: string, sourceId: string) =>
  (
    await db
      .select()
      .from(schema.xpEvents)
      .where(
        and(
          eq(schema.xpEvents.userId, userId),
          eq(schema.xpEvents.sourceType, sourceType),
          eq(schema.xpEvents.sourceId, sourceId),
        ),
      )
  )[0];

describe("goal rules", () => {
  it("suggests a size and pays the bonus for the size the steps support", () => {
    expect(suggestSize(2, 12)).toBe("small");
    expect(suggestSize(4, 2)).toBe("small");
    expect(suggestSize(4, 6)).toBe("medium");
    expect(suggestSize(10, 6)).toBe("big");
    expect(bonusSize("big", 5)).toBe("big");
    expect(bonusSize("big", 3)).toBe("medium");
    expect(bonusSize("medium", 2)).toBe("small");
  });
});

describe("goals", () => {
  it("ticks steps, finishes, pays the bonus after a week, and takes it back on untick", async () => {
    const u = await signUpWithWorkspace(app, `g1-${uniq()}`);
    const base = `/api/w/${u.personalId}/goals`;
    const c = await json<Res>(
      req(app, "POST", base, u.headers, {
        title: "Learn React",
        size: "medium",
        dueDate: `${today.slice(0, 4)}-12-31`,
        steps: [{ title: "Course" }, { title: "Side project" }, { title: "Deploy" }],
      }),
    );
    expect(c.goal).toMatchObject({ status: "active", done: 0, total: 3, bonus: { size: "medium", amount: 300 } });
    const [a, b, d] = c.goal.steps;
    expect(
      (await json<Res>(req(app, "PATCH", `${base}/${c.goal.id}/steps/${a!.id}`, u.headers, { done: true }))).xp,
    ).toBe(20);
    await req(app, "PATCH", `${base}/${c.goal.id}/steps/${b!.id}`, u.headers, { done: true });
    const fin = await json<Res>(req(app, "PATCH", `${base}/${c.goal.id}/steps/${d!.id}`, u.headers, { done: true }));
    // Finished, but the bonus waits until the goal is a week old.
    expect(fin.xp).toBe(20);
    expect(fin.goal).toMatchObject({ status: "done", done: 3, bonus: { paidOn: null, dueOn: addDays(today, 7) } });

    // A week later (simulated), the next visit pays it.
    await db
      .update(schema.goals)
      .set({ createdAt: sql`now() - interval '8 days'` })
      .where(eq(schema.goals.id, c.goal.id));
    const later = await json<{ goals: Goal[] }>(req(app, "GET", base, u.headers));
    expect(later.goals[0]).toMatchObject({ status: "done", xpEarned: 360, bonus: { paidOn: today, dueOn: null } });

    // Unticking on a later day still takes the step and the bonus back.
    await db
      .update(schema.xpEvents)
      .set({ localDate: addDays(today, -3) })
      .where(eq(schema.xpEvents.sourceId, d!.id));
    const un = await json<Res>(req(app, "PATCH", `${base}/${c.goal.id}/steps/${d!.id}`, u.headers, { done: false }));
    expect(un.xp).toBe(-320);
    expect(un.goal).toMatchObject({ status: "active", done: 2, xpEarned: 40 });
    expect(await xpOf(u.userId, "goal_done", c.goal.id)).toBeUndefined();

    // A finished goal can't be paused; an open one can, and its steps wait until it's resumed.
    const p = await json<Res>(req(app, "PATCH", `${base}/${c.goal.id}`, u.headers, { status: "paused" }));
    expect(p.goal.status).toBe("paused");
    expect((await req(app, "PATCH", `${base}/${c.goal.id}/steps/${d!.id}`, u.headers, { done: true })).status).toBe(
      409,
    );
    await req(app, "PATCH", `${base}/${c.goal.id}`, u.headers, { status: "active" });

    // Deleting the goal takes back everything it earned, so it can't be repeated for XP.
    const del = await json<{ xp: number; progress: { totalXp: number } }>(
      req(app, "DELETE", `${base}/${c.goal.id}`, u.headers),
    );
    expect(del.xp).toBe(-40);
    expect(del.progress.totalXp).toBe(0);
  });

  it("refuses empty goals, too many steps, and deleting the last step", async () => {
    const u = await signUpWithWorkspace(app, `g2-${uniq()}`);
    const base = `/api/w/${u.personalId}/goals`;
    const due = `${today.slice(0, 4)}-12-31`;
    expect(
      (await req(app, "POST", base, u.headers, { title: "x", size: "small", dueDate: due, steps: [] })).status,
    ).toBe(400);
    const many = Array.from({ length: 21 }, (_, i) => ({ title: `s${i}` }));
    expect(
      (await req(app, "POST", base, u.headers, { title: "x", size: "big", dueDate: due, steps: many })).status,
    ).toBe(400);
    const g = await json<Res>(
      req(app, "POST", base, u.headers, { title: "One", size: "small", dueDate: due, steps: [{ title: "Only" }] }),
    );
    expect((await req(app, "DELETE", `${base}/${g.goal.id}/steps/${g.goal.steps[0]!.id}`, u.headers)).status).toBe(400);
  });

  it("linked steps tick themselves from trackers and stay ticked", async () => {
    const u = await signUpWithWorkspace(app, `g3-${uniq()}`);
    const t = `/api/w/${u.personalId}/trackers`;
    const base = `/api/w/${u.personalId}/goals`;
    const weight = await json<{ id: string }>(
      req(app, "POST", t, u.headers, {
        name: "Weight",
        type: "number",
        unit: "kg",
        aggregation: "latest",
        direction: "decrease",
      }),
    );
    const pages = await json<{ id: string }>(
      req(app, "POST", t, u.headers, { name: "Pages read", type: "number", unit: "pages", aggregation: "sum" }),
    );
    await req(app, "POST", `${t}/${weight.id}/entries`, u.headers, { value: 92 });
    const g = await json<Res>(
      req(app, "POST", base, u.headers, {
        title: "Reach 85 kg",
        size: "big",
        dueDate: `${today.slice(0, 4)}-12-31`,
        steps: [
          { title: "Reach 90 kg", link: { type: "tracker", id: weight.id, target: 90 } },
          { title: "Read 100 pages", link: { type: "tracker", id: pages.id, target: 100 } },
        ],
      }),
    );
    expect(g.goal.steps.every((s) => !s.done)).toBe(true);
    expect(g.goal.steps[0]!.link).toMatchObject({ current: 92, direction: "decrease", unit: "kg" });

    // Logging under the target ticks the step: +5 for the log, +20 for the step.
    const e = await json<{ xp: number }>(req(app, "POST", `${t}/${weight.id}/entries`, u.headers, { value: 89.5 }));
    expect(e.xp).toBe(25);
    // Going back up doesn't untick a milestone already reached.
    await req(app, "POST", `${t}/${weight.id}/entries`, u.headers, { value: 93 });
    // Sum trackers count the total since the goal started.
    await req(app, "POST", `${t}/${pages.id}/entries`, u.headers, { value: 60 });
    await req(app, "POST", `${t}/${pages.id}/entries`, u.headers, { value: 50 });
    const d = await json<Goal>(req(app, "GET", `${base}/${g.goal.id}`, u.headers));
    expect(d.steps.map((s) => [s.done, s.auto])).toEqual([
      [true, true],
      [true, true],
    ]);
    expect(d.status).toBe("done");
    expect(d.activity?.some((a) => a.text.startsWith("Reach 90 kg ticked itself · +20 XP"))).toBe(true);
    // A linked step can't be ticked by hand.
    expect(
      (await req(app, "PATCH", `${base}/${g.goal.id}/steps/${d.steps[0]!.id}`, u.headers, { done: false })).status,
    ).toBe(400);
  });

  it("paused goals don't tick; a link must belong to the workspace", async () => {
    const a = await signUpWithWorkspace(app, `g4a-${uniq()}`);
    const b = await signUpWithWorkspace(app, `g4b-${uniq()}`);
    const bWeight = await json<{ id: string }>(
      req(app, "POST", `/api/w/${b.personalId}/trackers`, b.headers, {
        name: "Weight",
        type: "number",
        unit: "kg",
        aggregation: "latest",
        direction: "decrease",
      }),
    );
    const base = `/api/w/${a.personalId}/goals`;
    const due = `${today.slice(0, 4)}-12-31`;
    const foreign = await req(app, "POST", base, a.headers, {
      title: "Peek",
      size: "small",
      dueDate: due,
      steps: [{ title: "x", link: { type: "tracker", id: bWeight.id, target: 1 } }],
    });
    expect(foreign.status).toBe(400);

    const t = `/api/w/${a.personalId}/trackers`;
    const coding = await json<{ id: string }>(
      req(app, "POST", t, a.headers, { name: "Coding", type: "rating", aggregation: "latest", category: "skill" }),
    );
    const g = await json<Res>(
      req(app, "POST", base, a.headers, {
        title: "Code well",
        size: "small",
        dueDate: due,
        steps: [{ title: "Coding 7", link: { type: "tracker", id: coding.id, target: 7 } }, { title: "Ship" }],
      }),
    );
    await req(app, "PATCH", `${base}/${g.goal.id}`, a.headers, { status: "paused" });
    await req(app, "POST", `${t}/${coding.id}/entries`, a.headers, { value: 8 });
    expect((await json<Goal>(req(app, "GET", `${base}/${g.goal.id}`, a.headers))).steps[0]!.done).toBe(false);
    const r = await json<Res>(req(app, "PATCH", `${base}/${g.goal.id}`, a.headers, { status: "active" }));
    expect(r.goal.steps[0]!.done).toBe(true);
    expect(r.xp).toBe(20);
    // Another user can't see the goal.
    expect((await req(app, "GET", `${base}/${g.goal.id}`, b.headers)).status).toBe(404);
  });

  it("works in a shared workspace: savings links, XP to whoever ticks, delete for the creator", async () => {
    const owner = await signUpWithWorkspace(app, `g5o-${uniq()}`);
    const member = await signUpWithWorkspace(app, `g5m-${uniq()}`);
    const org = await json<{ id: string }>(
      req(app, "POST", "/api/auth/organization/create", owner.headers, { name: "Home", slug: `home-g-${Date.now()}` }),
    );
    await db
      .insert(schema.member)
      .values({ organizationId: org.id, userId: member.userId, role: "member", createdAt: new Date() });
    const m = `/api/w/${org.id}/money`;
    const fund = await json<{ id: string }>(
      req(app, "POST", `${m}/savings`, owner.headers, { name: "Emergency fund", target: 10_000_000 }),
    );
    const base = `/api/w/${org.id}/goals`;
    // Trackers are personal, so a shared goal can't follow one.
    const tr = await json<{ id: string }>(
      req(app, "POST", `/api/w/${owner.personalId}/trackers`, owner.headers, {
        name: "Steps",
        type: "number",
        aggregation: "sum",
      }),
    );
    expect(
      (
        await req(app, "POST", base, owner.headers, {
          title: "x",
          size: "small",
          dueDate: `${today.slice(0, 4)}-12-31`,
          steps: [{ title: "x", link: { type: "tracker", id: tr.id, target: 1 } }],
        })
      ).status,
    ).toBe(400);
    const g = await json<Res>(
      req(app, "POST", base, owner.headers, {
        title: "Save ₱100,000",
        size: "big",
        dueDate: `${today.slice(0, 4)}-12-31`,
        steps: [
          { title: "Save ₱50,000", link: { type: "savings", id: fund.id, target: 50000 } },
          { title: "Open the account" },
        ],
      }),
    );
    const [linked, manual] = g.goal.steps;
    const tick = await json<Res>(
      req(app, "PATCH", `${base}/${g.goal.id}/steps/${manual!.id}`, member.headers, { done: true }),
    );
    expect(tick.xp).toBe(20);
    expect((await xpOf(member.userId, "goal_step", manual!.id))?.amount).toBe(20);
    expect(tick.goal.steps[1]!.doneBy?.id).toBe(member.userId);

    // The member's contribution reaches ₱50,000: the step ticks itself, XP to the goal's creator.
    const c = await json<{ xp: number }>(
      req(app, "POST", `${m}/savings/${fund.id}/contributions`, member.headers, { amount: 5_000_000 }),
    );
    expect(c.xp).toBe(0);
    expect((await xpOf(owner.userId, "goal_step", linked!.id))?.amount).toBe(20);

    // The member can't undo or remove steps that earned someone else XP.
    const ownerStep = await json<Res>(
      req(app, "POST", `${base}/${g.goal.id}/steps`, owner.headers, { title: "Pick a bank" }),
    );
    const pick = ownerStep.goal.steps.find((x) => x.title === "Pick a bank")!;
    await req(app, "PATCH", `${base}/${g.goal.id}/steps/${pick.id}`, owner.headers, { done: true });
    expect(
      (await req(app, "PATCH", `${base}/${g.goal.id}/steps/${pick.id}`, member.headers, { done: false })).status,
    ).toBe(403);
    expect((await req(app, "DELETE", `${base}/${g.goal.id}/steps/${pick.id}`, member.headers)).status).toBe(403);
    expect((await req(app, "DELETE", `${base}/${g.goal.id}`, member.headers)).status).toBe(403);
    // The owner finished the goal; the member can't reopen it (and take the owner's bonus) by adding or unticking.
    const fin = await json<Goal>(req(app, "GET", `${base}/${g.goal.id}`, owner.headers));
    expect(fin.status).toBe("done");
    await db.update(schema.goals).set({ doneBy: owner.userId }).where(eq(schema.goals.id, g.goal.id));
    expect((await req(app, "POST", `${base}/${g.goal.id}/steps`, member.headers, { title: "Sneak" })).status).toBe(403);
    expect(
      (await req(app, "PATCH", `${base}/${g.goal.id}/steps/${manual!.id}`, member.headers, { done: false })).status,
    ).toBe(403);
    expect((await req(app, "PATCH", `${base}/${g.goal.id}`, member.headers, { size: "small" })).status).toBe(403);
    const del = await json<{ xp: number }>(req(app, "DELETE", `${base}/${g.goal.id}`, owner.headers));
    expect(del.xp).toBe(-40);
    expect(await xpOf(member.userId, "goal_step", manual!.id)).toBeUndefined();
  });
});
