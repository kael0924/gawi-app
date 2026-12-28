import { describe, expect, it } from "vitest";
import { addDays, todayIn } from "../src/lib/dates.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app } = setupApp();
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const para = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const today = todayIn("Asia/Manila");

type Day = {
  entry: { mood: number | null; words: number; tags: string[]; prompt: string | null } | null;
  facts: {
    trackers: { name: string; value: number }[];
    tasksDone: number;
    calories: { kcal: number; goal: number | null } | null;
  };
};
type Save = { entry: Day["entry"]; xp: number };

describe("diary", () => {
  it("one entry per day; only today's earns XP, once; emptying it takes the XP back", async () => {
    const u = await signUpWithWorkspace(app, `dy-${uniq()}`);
    const base = `/api/w/${u.personalId}/diary`;
    const first = (await (await req(app, "PUT", `${base}/${today}`, u.headers, { mood: 4 })).json()) as Save;
    expect(first.xp).toBe(10);
    expect(first.entry?.mood).toBe(4);
    const second = (await (
      await req(app, "PUT", `${base}/${today}`, u.headers, {
        content: para("Noche Buena prep with Ana"),
        tags: ["Family"],
        prompt: "What made today good?",
      })
    ).json()) as Save;
    expect(second.xp).toBe(0);
    expect(second.entry).toMatchObject({ mood: 4, words: 5, tags: ["Family"], prompt: "What made today good?" });

    const past = addDays(today, -3);
    const back = (await (
      await req(app, "PUT", `${base}/${past}`, u.headers, { mood: 2, content: para("Rainy") })
    ).json()) as Save;
    expect(back.xp).toBe(0);
    expect((await req(app, "PUT", `${base}/${addDays(today, 1)}`, u.headers, { mood: 3 })).status).toBe(400);
    expect((await req(app, "PUT", `${base}/2026-02-30`, u.headers, { mood: 3 })).status).toBe(400);
    expect((await req(app, "PUT", `${base}/${today}`, u.headers, { mood: 9 })).status).toBe(400);

    const cleared = (await (
      await req(app, "PUT", `${base}/${today}`, u.headers, { mood: null, content: { type: "doc", content: [] } })
    ).json()) as Save;
    expect(cleared).toMatchObject({ entry: null, xp: -10 });
    const p = (await (await req(app, "GET", "/api/progress", u.headers)).json()) as { totalXp: number };
    expect(p.totalXp).toBe(0);
  });

  it("shows facts from the day, the month, search and on this day", async () => {
    const u = await signUpWithWorkspace(app, `df-${uniq()}`);
    const w = `/api/w/${u.personalId}`;
    const tr = (await (
      await req(app, "POST", `${w}/trackers`, u.headers, {
        name: "Water",
        type: "number",
        unit: "ml",
        aggregation: "sum",
      })
    ).json()) as { id: string };
    await req(app, "POST", `${w}/trackers/${tr.id}/entries`, u.headers, { value: 250 });
    await req(app, "POST", `${w}/trackers/${tr.id}/entries`, u.headers, { value: 500 });
    const t = (await (await req(app, "POST", `${w}/tasks`, u.headers, { title: "Wrap gifts" })).json()) as {
      id: string;
    };
    await req(app, "PATCH", `${w}/tasks/${t.id}`, u.headers, { status: "done" });
    const day = (await (await req(app, "GET", `${w}/diary/${today}`, u.headers)).json()) as Day;
    expect(day.entry).toBeNull();
    expect(day.facts).toEqual({
      trackers: [{ name: "Water", type: "number", unit: "ml", value: 750 }],
      tasksDone: 1,
      calories: null,
    });
    // Calories come from Food, not from a tracker: the day's total, with the goal when one is set.
    const food = `${w}/food`;
    const bowl = (await (
      await req(app, "POST", `${food}/foods`, u.headers, { name: "Test bowl", servingLabel: "1 bowl", kcal: 450 })
    ).json()) as { id: string };
    await req(app, "POST", `${food}/logs`, u.headers, { date: today, meal: "lunch", foodId: bowl.id, quantity: 2 });
    const fed = (await (await req(app, "GET", `${w}/diary/${today}`, u.headers)).json()) as Day;
    expect(fed.facts.calories).toEqual({ kcal: 900, goal: null });

    await req(app, "PUT", `${w}/diary/${today}`, u.headers, { mood: 5, content: para("Lola let me stir the adobo") });
    const lastYear = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
    await req(app, "PUT", `${w}/diary/${lastYear}`, u.headers, { mood: 4, content: para("Noche Buena at Lola's") });
    const m = (await (await req(app, "GET", `${w}/diary?month=${today.slice(0, 7)}`, u.headers)).json()) as {
      days: { date: string; mood: number }[];
    };
    expect(m.days).toEqual([{ date: today, mood: 5, preview: "Lola let me stir the adobo" }]);
    const found = (await (await req(app, "GET", `${w}/diary/search?q=adob`, u.headers)).json()) as { date: string }[];
    expect(found.map((f) => f.date)).toEqual([today]);
    const otd = (await (await req(app, "GET", `${w}/diary/on-this-day?date=${today}`, u.headers)).json()) as {
      date: string;
    }[];
    expect(otd.map((f) => f.date)).toEqual([lastYear]);
  });

  it("clearing your entry never touches another user's XP", async () => {
    const a = await signUpWithWorkspace(app, `dxa-${uniq()}`);
    const b = await signUpWithWorkspace(app, `dxb-${uniq()}`);
    await req(app, "PUT", `/api/w/${a.personalId}/diary/${today}`, a.headers, { mood: 3 });
    await req(app, "PUT", `/api/w/${b.personalId}/diary/${today}`, b.headers, { mood: 4 });
    await req(app, "PUT", `/api/w/${a.personalId}/diary/${today}`, a.headers, { mood: null });
    await req(app, "DELETE", `/api/w/${a.personalId}/diary/${today}`, a.headers);
    const xpOf = async (h: Record<string, string>) =>
      ((await (await req(app, "GET", "/api/progress", h)).json()) as { totalXp: number }).totalXp;
    expect(await xpOf(a.headers)).toBe(0);
    expect(await xpOf(b.headers)).toBe(10);
  });

  it("is personal only and private", async () => {
    const a = await signUpWithWorkspace(app, `da-${uniq()}`);
    const b = await signUpWithWorkspace(app, `db-${uniq()}`);
    await req(app, "PUT", `/api/w/${a.personalId}/diary/${today}`, a.headers, { mood: 3 });
    expect((await req(app, "GET", `/api/w/${a.personalId}/diary/${today}`, b.headers)).status).toBe(404);
    const b2 = (await (await req(app, "GET", `/api/w/${b.personalId}/diary/${today}`, b.headers)).json()) as Day;
    expect(b2.entry).toBeNull();
    const org = (await (
      await req(app, "POST", "/api/auth/organization/create", a.headers, { name: "Home", slug: `home-d-${Date.now()}` })
    ).json()) as { id: string };
    expect((await req(app, "GET", `/api/w/${org.id}/diary/${today}`, a.headers)).status).toBe(403);
    expect((await req(app, "PUT", `/api/w/${org.id}/diary/${today}`, a.headers, { mood: 3 })).status).toBe(403);
  });
});
