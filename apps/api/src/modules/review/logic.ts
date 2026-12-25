// Pure review maths, shared by the year/month review and Compare periods so the two never disagree.
import { addDays, weekStart } from "../../lib/dates.ts";
import { isScheduled, round } from "../trackers/logic.ts";

export type Better = "up" | "down";
export type Verdict = "good" | "worse" | "same" | "nodata";

/** Changes under 1% count as Same. No data on either side means no change at all, never a comparison with zero. */
export function verdict(a: number | null, b: number | null, better: Better) {
  if (a === null || b === null) return { change: null, pct: null, verdict: "nodata" as Verdict };
  const change = round(b - a);
  const pct = a === 0 ? null : round((change / Math.abs(a)) * 100, 1);
  const same = change === 0 || (pct !== null && Math.abs(pct) < 1);
  const v: Verdict = same ? "same" : (better === "up") === change > 0 ? "good" : "worse";
  return { change, pct, verdict: v };
}

export const betterOf = (direction: string): Better => (direction === "decrease" ? "down" : "up");

/** Days of `values` inside [from, to], sorted. */
export const daysIn = (values: Map<string, number>, from: string, to: string) =>
  [...values.keys()].filter((d) => d >= from && d <= to).sort();

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/**
 * Measures (weight, a skill rating): the start is where you were going in, the latest value before the period
 * (so December compares with Nov 30), or the first value in the period if there was none. The end is the last
 * value in the period.
 */
export function measureChange(
  values: Map<string, number>,
  carryIn: number | null,
  from: string,
  to: string,
  better: Better,
) {
  const days = daysIn(values, from, to);
  if (!days.length) return null;
  const start = carryIn ?? values.get(days[0]!)!;
  const end = values.get(days.at(-1)!)!;
  // One value and nothing before it: no change to speak of.
  const v = carryIn === null && days.length < 2 ? verdict(null, null, better) : verdict(start, end, better);
  return { start, end, ...v };
}

/**
 * Daily totals (water, sleep): the average of the first 7 logged days against the last 7. With fewer than 14
 * logged days the two windows would overlap, so only the average is given.
 */
export function dailyChange(values: Map<string, number>, from: string, to: string, better: Better) {
  const days = daysIn(values, from, to);
  if (!days.length) return null;
  const average = round(mean(days.map((d) => values.get(d)!))!);
  if (days.length < 14) return { average, start: null, end: null, ...verdict(null, null, better) };
  const start = round(mean(days.slice(0, 7).map((d) => values.get(d)!))!);
  const end = round(mean(days.slice(-7).map((d) => values.get(d)!))!);
  return { average, start, end, ...verdict(start, end, better) };
}

/** Month with the best average (highest, or lowest when lower is better). Needs two months to mean anything. */
export function bestMonth(values: Map<string, number>, from: string, to: string, better: Better) {
  const byMonth = new Map<string, number[]>();
  for (const d of daysIn(values, from, to))
    byMonth.set(d.slice(0, 7), [...(byMonth.get(d.slice(0, 7)) ?? []), values.get(d)!]);
  if (byMonth.size < 2) return null;
  let best: { month: string; value: number } | null = null;
  for (const [month, xs] of byMonth) {
    const v = round(mean(xs)!);
    if (!best || (better === "up" ? v > best.value : v < best.value)) best = { month, value: v };
  }
  return best;
}

/** Days (or weeks, for weekly habits) kept against those scheduled, and the longest unbroken run. */
export function habitStats(
  def: { schedule: string; days: number[] },
  values: Map<string, number>,
  from: string,
  to: string,
) {
  const kept = (d: string) => (values.get(d) ?? 0) > 0;
  if (def.schedule === "weekly") {
    const weeks: string[] = [];
    for (let w = weekStart(from); w <= to; w = addDays(w, 7)) weeks.push(w);
    const keptWeeks = new Set(daysIn(values, from, to).filter(kept).map(weekStart));
    let run = 0;
    let longest = 0;
    for (const w of weeks) {
      run = keptWeeks.has(w) ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    return {
      unit: "week" as const,
      kept: keptWeeks.size,
      scheduled: weeks.length,
      pct: pctOf(keptWeeks.size, weeks.length),
      longest,
    };
  }
  let scheduled = 0;
  let done = 0;
  let run = 0;
  let longest = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!isScheduled(def, d)) continue;
    scheduled++;
    if (kept(d)) {
      done++;
      run++;
      longest = Math.max(longest, run);
    } else run = 0;
  }
  return { unit: "day" as const, kept: done, scheduled, pct: pctOf(done, scheduled), longest };
}

const pctOf = (n: number, of: number) => (of ? round((n / of) * 100, 0) : null);

/** Longest run of consecutive days in a sorted list. */
export function longestRun(days: string[]) {
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of days) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/**
 * Calendar months covered by a range, as a fraction (each month counts days covered ÷ days in that month), so a
 * full January and a full February are both exactly 1 and money compares per month fairly.
 */
export function monthsIn(from: string, to: string) {
  let total = 0;
  let d = from;
  while (d <= to) {
    const [y, m] = d.split("-").map(Number) as [number, number];
    const len = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const last = `${d.slice(0, 7)}-${String(len).padStart(2, "0")}`;
    const end = last < to ? last : to;
    total += (Number(end.slice(8)) - Number(d.slice(8)) + 1) / len;
    d = addDays(last, 1);
  }
  return Math.max(total, 1 / 31);
}

/** Inclusive length of a range in days. */
export const spanDays = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
