// Year/month review and Compare periods (design: review.html), computed on request from each module's data.
// Health, food and diary areas appear only in the owner's personal workspace (PLAN §5), like Today.

import { and, desc, eq, gte, isNotNull, isNull, lte, schema, sql } from "@gawi/db";
import { REVIEW_MIN_DAYS } from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import type { Ctx } from "../../lib/ctx.ts";
import { addDays } from "../../lib/dates.ts";
import { levelFromXp } from "../../lib/xp.ts";
import { listGoals } from "../goals/service.ts";
import { isFlow } from "../money/service.ts";
import { BADGES } from "../progress/badges.ts";
import { syncUserBadges } from "../progress/service.ts";
import { round } from "../trackers/logic.ts";
import {
  type Better,
  bestMonth,
  betterOf,
  dailyChange,
  daysIn,
  habitStats,
  longestRun,
  measureChange,
  monthsIn,
  spanDays,
  type Verdict,
  verdict,
} from "./logic.ts";

const TD = schema.trackerDefinitions;
const TE = schema.trackerEntries;
const MX = schema.moneyTransactions;
const MC = schema.moneyCategories;
const TK = schema.tasks;
const DI = schema.diaryEntries;
const XE = schema.xpEvents;

/** A habit counts from the day it was made, or from its first logged day if earlier history was back-filled. */
export function habitSince(createdAt: Date, values: Map<string, number>) {
  let since = createdAt.toISOString().slice(0, 10);
  for (const d of values.keys()) if (d < since) since = d;
  return since;
}

export type Kind = "number" | "duration" | "rating" | "percent" | "count" | "days" | "money" | "mood";

/** Everything both pages need for one period, read once. */
async function loadPeriod(ctx: Ctx, personal: boolean, from: string, to: string) {
  const [money, cats, taskDays, xp, xpBefore, xpDays] = await Promise.all([
    ctx.db
      .select({
        month: sql<string>`to_char(${MX.occurredOn}, 'YYYY-MM')`,
        income: sql<string>`coalesce(sum(coalesce(${MX.baseAmount}, ${MX.amount})) filter (where ${MX.type} = 'income'), 0)`,
        spent: sql<string>`coalesce(sum(coalesce(${MX.baseAmount}, ${MX.amount})) filter (where ${MX.type} = 'expense'), 0)`,
      })
      .from(MX)
      .where(
        and(
          eq(MX.workspaceId, ctx.workspaceId),
          isNull(MX.deletedAt),
          isFlow,
          gte(MX.occurredOn, from),
          lte(MX.occurredOn, to),
        ),
      )
      .groupBy(sql`1`)
      .orderBy(sql`1`),
    ctx.db
      .select({
        name: sql<string>`coalesce(${MC.name}, 'Uncategorised')`,
        spent: sql<string>`sum(coalesce(${MX.baseAmount}, ${MX.amount}))`,
      })
      .from(MX)
      .leftJoin(MC, eq(MC.id, MX.categoryId))
      .where(
        and(
          eq(MX.workspaceId, ctx.workspaceId),
          isNull(MX.deletedAt),
          isFlow,
          eq(MX.type, "expense"),
          gte(MX.occurredOn, from),
          lte(MX.occurredOn, to),
        ),
      )
      .groupBy(sql`1`)
      .orderBy(desc(sql`2`))
      .limit(5),
    (() => {
      const day = sql<string>`((${TK.completedAt} at time zone ${ctx.tz})::date)::text`;
      return (
        ctx.db
          .select({ day, n: sql<number>`count(*)::int` })
          .from(TK)
          .where(
            and(
              eq(TK.workspaceId, ctx.workspaceId),
              eq(TK.status, "done"),
              isNotNull(TK.completedAt),
              sql`(${TK.completedAt} at time zone ${ctx.tz})::date between ${from}::date and ${to}::date`,
            ),
          )
          // By position: the timezone is a bound parameter, so the expression can't be repeated.
          .groupBy(sql`1`)
      );
    })(),
    xpSum(ctx, sql`${XE.localDate} between ${from}::date and ${to}::date`),
    xpSum(ctx, sql`${XE.localDate} < ${from}::date`),
    ctx.db
      .selectDistinct({ d: XE.localDate })
      .from(XE)
      .where(and(eq(XE.userId, ctx.userId), gte(XE.localDate, from), lte(XE.localDate, to)))
      .orderBy(XE.localDate),
  ]);
  const income = money.reduce((s, m) => s + Number(m.income), 0);
  const spent = money.reduce((s, m) => s + Number(m.spent), 0);
  const base = {
    from,
    to,
    money: {
      income,
      spent,
      saved: income - spent,
      rate: income > 0 ? round(((income - spent) / income) * 100, 1) : null,
      months: money.map((m) => ({ month: m.month, income: Number(m.income), spent: Number(m.spent) })),
      perMonth: monthsIn(from, to),
      categories: cats.map((c) => ({ name: c.name, spent: Number(c.spent) })),
    },
    tasks: { days: taskDays, total: taskDays.reduce((s, r) => s + r.n, 0) },
    game: { xp, xpBefore, days: xpDays.map((r) => r.d) },
  };
  if (!personal) return { ...base, trackers: [], moods: null };

  const defs = await ctx.db
    .select()
    .from(TD)
    .where(eq(TD.workspaceId, ctx.workspaceId))
    .orderBy(TD.sortOrder, TD.createdAt);
  const [perDay, carry, diary] = await Promise.all([
    // One row per tracker per day, combined in SQL the same way the Trackers page combines a day.
    ctx.db
      .select({
        id: TE.trackerId,
        day: TE.localDate,
        sum: sql<number>`sum(${TE.value})::float`,
        avg: sql<number>`avg(${TE.value})::float`,
        latest: sql<number>`(array_agg(${TE.value} order by ${TE.occurredAt} desc))[1]::float`,
      })
      .from(TE)
      .where(and(eq(TE.workspaceId, ctx.workspaceId), gte(TE.localDate, from), lte(TE.localDate, to)))
      .groupBy(TE.trackerId, TE.localDate),
    // Where each measure stood going in: the last entry before the period.
    ctx.db
      .selectDistinctOn([TE.trackerId], { id: TE.trackerId, value: TE.value })
      .from(TE)
      .where(and(eq(TE.workspaceId, ctx.workspaceId), sql`${TE.localDate} < ${from}::date`))
      .orderBy(TE.trackerId, desc(TE.localDate), desc(TE.occurredAt)),
    ctx.db
      .select({ mood: DI.mood })
      .from(DI)
      .where(and(eq(DI.workspaceId, ctx.workspaceId), gte(DI.localDate, from), lte(DI.localDate, to))),
  ]);
  const carryIn = new Map(carry.map((c) => [c.id, c.value]));
  const rowsByTracker = new Map<string, typeof perDay>();
  for (const r of perDay) rowsByTracker.set(r.id, [...(rowsByTracker.get(r.id) ?? []), r]);
  const trackers = defs
    .map((def) => {
      const values = new Map<string, number>();
      for (const r of rowsByTracker.get(def.id) ?? [])
        values.set(r.day, round(def.aggregation === "sum" ? r.sum : def.aggregation === "avg" ? r.avg : r.latest));
      return { def, values, carryIn: carryIn.get(def.id) ?? null };
    })
    .filter((t) => t.values.size > 0);
  const counts = [0, 0, 0, 0, 0];
  for (const d of diary) if (d.mood) counts[d.mood - 1]!++;
  const moods = diary.filter((d) => d.mood).map((d) => d.mood!);
  return {
    ...base,
    trackers,
    moods: {
      entries: diary.length,
      counts,
      average: moods.length ? round(moods.reduce((s, m) => s + m, 0) / moods.length, 1) : null,
    },
  };
}

async function xpSum(ctx: Ctx, cond: ReturnType<typeof sql>) {
  const [r] = await ctx.db
    .select({ n: sql<number>`coalesce(sum(${XE.amount}), 0)::int` })
    .from(XE)
    .where(and(eq(XE.userId, ctx.userId), cond));
  return r?.n ?? 0;
}

type Period = Awaited<ReturnType<typeof loadPeriod>>;
type TrackerData = Period["trackers"][number];
const kindOf = (t: TrackerData["def"]): Kind =>
  t.type === "duration" ? "duration" : t.type === "rating" ? "rating" : "number";
const isMeasure = (t: TrackerData["def"]) => t.aggregation === "latest";

/** Clamp the end to today; a period that hasn't started is an error. */
export function clampRange(ctx: Ctx, from: string, to: string) {
  if (from > ctx.today) throw new HTTPException(400, { message: "That period hasn't started yet" });
  return { from, end: to < ctx.today ? to : ctx.today, finished: to < ctx.today };
}

async function activeDays(ctx: Ctx, upTo: string) {
  const [r] = await ctx.db
    .select({ n: sql<number>`count(distinct ${XE.localDate})::int` })
    .from(XE)
    .where(and(eq(XE.userId, ctx.userId), lte(XE.localDate, upTo)));
  return r?.n ?? 0;
}

export async function review(ctx: Ctx, personal: boolean, fromIn: string, to: string) {
  const { from, end, finished } = clampRange(ctx, fromIn, to);
  // All logged days up to the end of the period, so a January or early-month review isn't held back.
  const daysLogged = await activeDays(ctx, end);
  if (daysLogged < REVIEW_MIN_DAYS)
    return { ready: false as const, from, to, end, daysLogged, needed: REVIEW_MIN_DAYS };

  const p = await loadPeriod(ctx, personal, from, end);
  const trackers = p.trackers.filter((t) => t.def.type !== "yes_no" && t.def.type !== "rating");
  const measures = trackers.map((t) => {
    const better = betterOf(t.def.direction);
    const base = { id: t.def.id, name: t.def.name, kind: kindOf(t.def), unit: t.def.unit, better, color: t.def.color };
    if (isMeasure(t.def)) {
      const c = measureChange(t.values, t.carryIn, from, end, better)!;
      return { ...base, method: "latest" as const, average: null, bestMonth: null, ...c };
    }
    return {
      ...base,
      method: "week-average" as const,
      bestMonth: bestMonth(t.values, from, end, better),
      ...dailyChange(t.values, from, end, better)!,
    };
  });
  const skills = p.trackers
    .filter((t) => t.def.type === "rating")
    .map((t) => ({
      id: t.def.id,
      name: t.def.name,
      goal: t.def.goalValue,
      ...measureChange(t.values, t.carryIn, from, end, "up")!,
    }));
  const habits = p.trackers
    .filter((t) => t.def.type === "yes_no")
    .map((t) => {
      const since = habitSince(t.def.createdAt, t.values);
      // biome-ignore lint/complexity/useMathMinMax: ISO date strings
      const start = since > from ? since : from;
      return { id: t.def.id, name: t.def.name, ...habitStats(t.def, t.values, start, end) };
    });

  // Tasks: by month for long periods, by week (Monday) for a month.
  const long = monthsIn(from, end) > 2;
  const buckets = new Map<string, number>();
  for (const r of p.tasks.days) {
    const key = long ? r.day.slice(0, 7) : mondayOf(r.day);
    buckets.set(key, (buckets.get(key) ?? 0) + r.n);
  }
  const bars = [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, n]) => ({ key, n }));
  const busiest = bars.reduce<{ key: string; n: number } | null>((b, x) => (!b || x.n > b.n ? x : b), null);

  const badges = await syncUserBadges(ctx.db, ctx.userId, ctx.today);
  const earned = badges
    .filter((b) => b.earnedOn && b.earnedOn >= from && b.earnedOn <= end)
    .map((b) => ({ key: b.key, name: b.name, earnedOn: b.earnedOn! }));
  const levelStart = levelFromXp(p.game.xpBefore).level;
  const levelEnd = levelFromXp(p.game.xpBefore + p.game.xp).level;

  const sameYear = from.slice(0, 4) === end.slice(0, 4);
  const goals = sameYear ? (await listGoals(ctx, Number(from.slice(0, 4)))).goals : [];

  // Savings rate, first full month with income against the last full one. The month in progress is left out:
  // its spending is mostly in while half its income may not be, so it always looked worse.
  const current = ctx.today.slice(0, 7);
  const withIncome = p.money.months.filter((m) => m.income > 0 && String(m.month).slice(0, 7) !== current);
  const rateOf = (m: { income: number; spent: number }) => round(((m.income - m.spent) / m.income) * 100, 1);
  const rate =
    withIncome.length >= 2
      ? {
          start: rateOf(withIncome[0]!),
          end: rateOf(withIncome.at(-1)!),
          ...verdict(rateOf(withIncome[0]!), rateOf(withIncome.at(-1)!), "up"),
        }
      : null;

  return {
    ready: true as const,
    from,
    to,
    end,
    finished,
    personal,
    headlines: headlines({ measures, skills, habits, rate, xpDays: p.game.days, tasks: p.tasks.total }),
    trackers: measures,
    skills,
    habits,
    money: {
      income: p.money.income,
      spent: p.money.spent,
      saved: p.money.saved,
      rate: p.money.rate,
      rateChange: rate,
      categories: p.money.categories,
    },
    tasks: { completed: p.tasks.total, bars, by: long ? ("month" as const) : ("week" as const), busiest },
    mood: p.moods,
    game: {
      xp: p.game.xp,
      levelStart,
      levelEnd,
      longestStreak: longestRun(p.game.days),
      badges: earned,
      badgeTotal: BADGES.length,
    },
    goals: goals.map((g) => ({
      id: g.id,
      title: g.title,
      size: g.size,
      status: g.status,
      done: g.done,
      total: g.total,
    })),
  };
}

const mondayOf = (d: string) => {
  const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
  return addDays(d, wd === 0 ? -6 : 1 - wd);
};

type Headline = {
  key: string;
  label: string;
  kind: Kind;
  unit: string;
  start: number | null;
  end: number;
  verdict: Verdict | null;
  best?: boolean;
  score: number;
};

/** The biggest real changes first; fewer than four when that's all the data says. */
function headlines(d: {
  measures: {
    id: string;
    name: string;
    kind: Kind;
    unit: string;
    method: "latest" | "week-average";
    start: number | null;
    end: number | null;
    pct: number | null;
    verdict: Verdict;
  }[];
  skills: { id: string; name: string; start: number; end: number; change: number | null }[];
  habits: { name: string; longest: number; unit: string }[];
  rate: { start: number; end: number; change: number | null; verdict: Verdict } | null;
  xpDays: string[];
  tasks: number;
}): Omit<Headline, "score">[] {
  const out: Headline[] = [];
  for (const m of d.measures)
    if (m.start !== null && m.end !== null && m.verdict !== "nodata" && m.verdict !== "same")
      out.push({
        key: `tracker:${m.id}`,
        label: m.name,
        kind: m.kind,
        unit: m.unit,
        start: m.start,
        end: m.end,
        verdict: m.verdict,
        score: Math.abs(m.pct ?? 0),
      });
  for (const s of d.skills)
    if (s.change)
      out.push({
        key: `skill:${s.id}`,
        label: s.name,
        kind: "rating",
        unit: "",
        start: s.start,
        end: s.end,
        verdict: s.change > 0 ? "good" : "worse",
        score: Math.abs(s.change) * 10,
      });
  if (d.rate && d.rate.verdict !== "same")
    out.push({
      key: "savings-rate",
      label: "Savings rate",
      kind: "percent",
      unit: "",
      start: d.rate.start,
      end: d.rate.end,
      verdict: d.rate.verdict,
      score: Math.abs(d.rate.change ?? 0),
    });
  // One of each kind first (a measure such as weight, a skill, the savings rate), as the design does, since a
  // percent, rating points and percentage points can't be ranked against each other. Daily totals fill the rest.
  const by = (prefix: string, pred: (h: Headline) => boolean = () => true) =>
    out.filter((h) => h.key.startsWith(prefix) && pred(h)).sort((a, b) => b.score - a.score);
  const measureIds = new Set(d.measures.filter((m) => m.method === "latest").map((m) => `tracker:${m.id}`));
  const firsts = [by("tracker:", (h) => measureIds.has(h.key))[0], by("skill:")[0], by("savings-rate")[0]].filter(
    (h): h is Headline => !!h,
  );
  const rest = out.filter((h) => !firsts.includes(h)).sort((a, b) => b.score - a.score);
  const top = [...firsts, ...rest].slice(0, 3);
  const habit = [...d.habits].sort((a, b) => b.longest - a.longest)[0];
  const streak = longestRun(d.xpDays);
  if (habit && habit.longest >= 3 && habit.unit === "day")
    top.push({
      key: "longest-habit",
      label: `Longest habit streak · ${habit.name}`,
      kind: "days",
      unit: "",
      start: null,
      end: habit.longest,
      verdict: null,
      best: true,
      score: 0,
    });
  else if (streak >= 3)
    top.push({
      key: "longest-streak",
      label: "Longest XP streak",
      kind: "days",
      unit: "",
      start: null,
      end: streak,
      verdict: null,
      best: true,
      score: 0,
    });
  if (top.length < 4 && d.tasks > 0)
    top.push({
      key: "tasks",
      label: "Tasks completed",
      kind: "count",
      unit: "",
      start: null,
      end: d.tasks,
      verdict: null,
      score: 0,
    });
  return top.slice(0, 4).map(({ score: _s, ...h }) => h);
}

/* ---------- Compare periods ---------- */

type Metric = {
  key: string;
  group: string;
  label: string;
  hint: string;
  better: Better;
  kind: Kind;
  unit: string;
  value: number | null;
};

/** `perWeek`: periods of different lengths, so counts become weekly rates instead of totals. */
function metrics(p: Period, perWeek: boolean): Metric[] {
  const weeks = spanDays(p.from, p.to) / 7;
  const count = (n: number) => (perWeek ? round(n / weeks, 1) : n);
  const countHint = perWeek ? "a week" : "in the period";
  const out: Metric[] = [];
  for (const t of p.trackers) {
    const base = { key: `tracker:${t.def.id}`, unit: t.def.unit, better: betterOf(t.def.direction) };
    const days = daysIn(t.values, p.from, p.to);
    const last = days.length ? t.values.get(days.at(-1)!)! : null;
    if (t.def.type === "rating")
      out.push({
        ...base,
        group: "Skills",
        label: t.def.name,
        hint: "rating at the end",
        kind: "rating",
        better: "up",
        value: last,
      });
    else if (t.def.type === "yes_no") {
      const since = habitSince(t.def.createdAt, t.values);
      // biome-ignore lint/complexity/useMathMinMax: ISO date strings
      const h = habitStats(t.def, t.values, since > p.from ? since : p.from, p.to);
      out.push({
        ...base,
        group: "Habits",
        label: t.def.name,
        hint: `${h.unit}s kept`,
        kind: "percent",
        better: "up",
        value: h.pct,
      });
    } else if (isMeasure(t.def))
      out.push({
        ...base,
        group: "Trackers",
        label: t.def.name,
        hint: "latest entry",
        kind: kindOf(t.def),
        value: last,
      });
    else
      out.push({
        ...base,
        group: "Trackers",
        label: t.def.name,
        hint: "average a logged day",
        kind: kindOf(t.def),
        value: days.length ? round(days.reduce((s, d) => s + t.values.get(d)!, 0) / days.length) : null,
      });
  }
  const m = p.money;
  const hasMoney = m.months.length > 0;
  out.push(
    {
      key: "tasks",
      group: "Tasks",
      label: "Tasks completed",
      hint: countHint,
      better: "up",
      kind: "count",
      unit: "",
      value: count(p.tasks.total),
    },
    {
      key: "income",
      group: "Money",
      label: "Income",
      hint: "a month",
      better: "up",
      kind: "money",
      unit: "",
      value: hasMoney ? Math.round(m.income / m.perMonth) : null,
    },
    {
      key: "spending",
      group: "Money",
      label: "Spending",
      hint: "a month",
      better: "down",
      kind: "money",
      unit: "",
      value: hasMoney ? Math.round(m.spent / m.perMonth) : null,
    },
    {
      key: "savings-rate",
      group: "Money",
      label: "Savings rate",
      hint: "of income saved",
      better: "up",
      kind: "percent",
      unit: "",
      value: m.rate,
    },
  );
  if (p.moods)
    out.push({
      key: "mood",
      group: "Diary",
      label: "Average mood",
      hint: "1 Rough to 5 Great",
      better: "up",
      kind: "mood",
      unit: "",
      value: p.moods.average,
    });
  out.push({
    key: "xp",
    group: "Game",
    label: "XP earned",
    hint: countHint,
    better: "up",
    kind: "count",
    unit: "",
    value: count(p.game.xp),
  });
  return out;
}

export async function compare(
  ctx: Ctx,
  personal: boolean,
  a: { from: string; to: string },
  b: { from: string; to: string },
) {
  const ra = clampRange(ctx, a.from, a.to);
  const rb = clampRange(ctx, b.from, b.to);
  const [pa, pb] = await Promise.all([
    loadPeriod(ctx, personal, ra.from, ra.end),
    loadPeriod(ctx, personal, rb.from, rb.end),
  ]);
  const perWeek = spanDays(ra.from, ra.end) !== spanDays(rb.from, rb.end);
  const ma = metrics(pa, perWeek);
  const mb = new Map(metrics(pb, perWeek).map((m) => [m.key, m]));
  const keys = [...new Set([...ma.map((m) => m.key), ...mb.keys()])];
  const byA = new Map(ma.map((m) => [m.key, m]));
  const rows = keys.map((key) => {
    const x = byA.get(key);
    const y = mb.get(key);
    const meta = (x ?? y)!;
    const av = x?.value ?? null;
    const bv = y?.value ?? null;
    return {
      key,
      group: meta.group,
      label: meta.label,
      hint: meta.hint,
      kind: meta.kind,
      unit: meta.unit,
      direction: meta.better,
      a: av,
      b: bv,
      ...verdict(av, bv, meta.better),
    };
  });
  return { a: { from: ra.from, to: ra.end }, b: { from: rb.from, to: rb.end }, personal, rows };
}
