// Pure tracker rules: how a day's entries combine, when a goal counts as met, schedules, streaks, then vs now.
import { addDays, weekdayOf, weekStart } from "../../lib/dates.ts";

export type Def = {
  type: string;
  aggregation: string;
  goalValue: number | null;
  direction: string;
  schedule: string;
  days: number[];
};
export type Entry = { value: number; occurredAt: Date; localDate: string };

export function dayValue(def: Pick<Def, "aggregation">, entries: Entry[]): number | null {
  if (!entries.length) return null;
  if (def.aggregation === "sum") return entries.reduce((s, e) => s + e.value, 0);
  if (def.aggregation === "avg") return entries.reduce((s, e) => s + e.value, 0) / entries.length;
  return [...entries].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime()).at(-1)!.value;
}

/**
 * Whether the goal is a daily target (water, sleep, exercise, habits) rather than a long-term target
 * (weight 85 kg, Coding 10/10). Only daily targets earn the +20 "daily goal met" XP and drive goal streaks.
 */
export const hasDailyGoal = (def: Def) =>
  def.goalValue !== null && (def.type === "yes_no" || def.aggregation !== "latest");

export function goalMet(def: Def, value: number | null): boolean {
  if (value === null || def.goalValue === null) return false;
  return def.direction === "decrease" ? value <= def.goalValue : value >= def.goalValue;
}

export function isScheduled(def: Pick<Def, "schedule" | "days">, day: string) {
  return def.schedule !== "days" || def.days.includes(weekdayOf(day));
}

/** A day "counts" toward the streak when the daily goal is met, or (no daily goal) when anything was logged. */
const counts = (def: Def, v: number | null) => (hasDailyGoal(def) ? goalMet(def, v) : v !== null);

export function streak(def: Def, values: Map<string, number>, today: string): number {
  if (def.schedule === "weekly") {
    const weeks = new Set([...values.keys()].map(weekStart));
    let w = weeks.has(weekStart(today)) ? weekStart(today) : addDays(weekStart(today), -7);
    let n = 0;
    while (weeks.has(w)) {
      n++;
      w = addDays(w, -7);
    }
    return n;
  }
  let d = today;
  // Today still in progress: don't break the streak just because it isn't met yet.
  if (!counts(def, values.get(today) ?? null)) d = addDays(today, -1);
  let n = 0;
  for (let i = 0; i < 1000; i++, d = addDays(d, -1)) {
    if (!isScheduled(def, d)) continue;
    if (!counts(def, values.get(d) ?? null)) break;
    n++;
  }
  return n;
}

export type Comparison = {
  baseline: { value: number; date: string };
  current: { value: number; date: string };
  change: number;
  percent: number | null;
  /** Judged against the goal direction: losing weight is good when the goal is to decrease. */
  good: boolean | null;
  method: "latest" | "week-average";
};

/**
 * Then vs now (PLAN §7). Measures (weight, ratings) compare the first value on/after the baseline with the latest.
 * Daily totals (water, sleep) compare the average of the first 7 logged days with the last 7 logged days.
 */
export function thenVsNow(def: Def, values: Map<string, number>, baselineFrom: string): Comparison | null {
  const days = [...values.keys()].filter((d) => d >= baselineFrom).sort();
  if (days.length < 2) return null;
  const isMeasure = def.aggregation === "latest" && def.type !== "yes_no";
  const avg = (ds: string[]) => ds.reduce((s, d) => s + values.get(d)!, 0) / ds.length;
  const first = isMeasure ? days.slice(0, 1) : days.slice(0, 7);
  const last = isMeasure ? days.slice(-1) : days.slice(-7);
  const b = avg(first);
  const c = avg(last);
  const change = c - b;
  const good = change === 0 ? null : def.direction === "decrease" ? change < 0 : change > 0;
  return {
    baseline: { value: round(b), date: first[0]! },
    current: { value: round(c), date: last.at(-1)! },
    change: round(change),
    percent: b === 0 ? null : round((change / b) * 100, 1),
    good,
    method: isMeasure ? "latest" : "week-average",
  };
}

export const round = (n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;
