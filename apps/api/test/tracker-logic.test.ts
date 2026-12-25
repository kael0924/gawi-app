import { describe, expect, it } from "vitest";
import { type Def, dayValue, goalMet, hasDailyGoal, streak, thenVsNow } from "../src/modules/trackers/logic.ts";

const water: Def = {
  type: "number",
  aggregation: "sum",
  goalValue: 3000,
  direction: "increase",
  schedule: "daily",
  days: [],
};
const weight: Def = {
  type: "number",
  aggregation: "latest",
  goalValue: 85,
  direction: "decrease",
  schedule: "daily",
  days: [],
};
const exercise: Def = { ...water, goalValue: 30, schedule: "days", days: [1, 2, 3, 4, 5] };
const e = (value: number, t: string) => ({ value, occurredAt: new Date(t), localDate: t.slice(0, 10) });

describe("tracker logic", () => {
  it("combines a day's entries by aggregation", () => {
    expect(dayValue(water, [e(500, "2026-12-25T01:00:00Z"), e(250, "2026-12-25T03:00:00Z")])).toBe(750);
    expect(dayValue(weight, [e(90.4, "2026-12-25T03:00:00Z"), e(90.8, "2026-12-25T01:00:00Z")])).toBe(90.4);
    expect(dayValue({ aggregation: "avg" }, [e(6, "2026-12-25T01:00:00Z"), e(8, "2026-12-25T02:00:00Z")])).toBe(7);
    expect(dayValue(water, [])).toBeNull();
  });

  it("knows which goals are daily and when they are met", () => {
    expect(hasDailyGoal(water)).toBe(true);
    expect(hasDailyGoal(weight)).toBe(false); // 85 kg is a long-term target
    expect(goalMet(water, 3000)).toBe(true);
    expect(goalMet(water, 2999)).toBe(false);
    expect(goalMet({ ...water, direction: "decrease", goalValue: 2000 }, 1800)).toBe(true);
  });

  it("counts goal streaks and keeps today's in-progress day from breaking them", () => {
    const v = new Map([
      ["2026-12-22", 3000],
      ["2026-12-23", 3100],
      ["2026-12-24", 3000],
      ["2026-12-25", 1200],
    ]);
    expect(streak(water, v, "2026-12-25")).toBe(3);
    v.set("2026-12-25", 3000);
    expect(streak(water, v, "2026-12-25")).toBe(4);
    v.delete("2026-12-23");
    expect(streak(water, v, "2026-12-25")).toBe(2);
  });

  it("skips unscheduled days (exercise on weekdays only)", () => {
    // Fri 18, Mon 21, Tue 22 met; weekend 19-20 unscheduled
    const v = new Map([
      ["2026-12-18", 30],
      ["2026-12-21", 45],
      ["2026-12-22", 30],
    ]);
    expect(streak(exercise, v, "2026-12-22")).toBe(3);
  });

  it("compares then vs now and judges it against the goal direction", () => {
    const v = new Map([
      ["2026-01-05", 110],
      ["2026-06-01", 100],
      ["2026-12-20", 90],
    ]);
    const c = thenVsNow(weight, v, "2026-01-01")!;
    expect(c).toMatchObject({
      baseline: { value: 110 },
      current: { value: 90 },
      change: -20,
      good: true,
      method: "latest",
    });
    expect(c.percent).toBe(-18.2);
    expect(thenVsNow(weight, new Map([["2026-12-20", 90]]), "2026-01-01")).toBeNull();
  });
});
