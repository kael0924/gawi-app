// Progress page data (design: progress.html): level, stats, 14-day XP, the year's activity grid and badges.
import { type Db, eq, schema, sql } from "@gawi/db";
import { addDays } from "../../lib/dates.ts";
import { getProgress } from "../../lib/xp.ts";
import { type Agg, BADGES, BIG_GOAL_XP, type DayRow } from "./badges.ts";

const X = schema.xpEvents;
const B = schema.userBadges;

async function ledgerByDay(db: Db, userId: string) {
  const rows = await db
    .select({
      day: X.localDate,
      source: X.sourceType,
      n: sql<number>`count(*)::int`,
      xp: sql<number>`coalesce(sum(${X.amount}), 0)::int`,
      big: sql<number>`(count(*) filter (where ${X.sourceType} = 'goal_done' and ${X.amount} = ${BIG_GOAL_XP}))::int`,
    })
    .from(X)
    .where(eq(X.userId, userId))
    .groupBy(X.localDate, X.sourceType)
    .orderBy(X.localDate);
  const byDay = new Map<string, DayRow[]>();
  for (const r of rows) {
    const list = byDay.get(r.day) ?? [];
    list.push(r);
    byDay.set(r.day, list);
  }
  return { days: [...byDay.keys()].sort(), byDay } satisfies Agg;
}

function longestRun(days: string[]) {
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

/** 0 for no XP, then 1-4 by quartile of the year's active days (GitHub-style). */
function levels(values: number[]) {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
  const [q1, q2, q3] = [q(0.25), q(0.5), q(0.75)];
  return (v: number) => (v <= 0 ? 0 : v <= q1 ? 1 : v <= q2 ? 2 : v <= q3 ? 3 : 4);
}

/** Records any badge whose requirement is met, then returns the whole catalogue with progress. */
async function syncBadges(db: Db, userId: string, agg: Agg, today: string) {
  const states = BADGES.map((b) => ({ def: b, ...b.check(agg, today) }));
  const met = states.filter((s) => s.earnedOn);
  if (met.length)
    await db
      .insert(B)
      .values(met.map((s) => ({ userId, badge: s.def.key, earnedOn: s.earnedOn! })))
      .onConflictDoNothing();
  const kept = new Map(
    (await db.select({ badge: B.badge, earnedOn: B.earnedOn }).from(B).where(eq(B.userId, userId))).map((r) => [
      r.badge,
      r.earnedOn,
    ]),
  );
  return states.map((s) => {
    const earnedOn = kept.get(s.def.key) ?? null;
    return {
      key: s.def.key,
      name: s.def.name,
      how: s.def.how,
      earnedOn,
      value: earnedOn ? s.target : s.value,
      target: s.target,
    };
  });
}

export async function progressPage(db: Db, userId: string, today: string, year?: number) {
  const thisYear = Number(today.slice(0, 4));
  const y = year ?? thisYear;
  const [player, agg] = await Promise.all([getProgress(db, userId, today), ledgerByDay(db, userId)]);
  const xpOn = (d: string) => (agg.byDay.get(d) ?? []).reduce((s, r) => s + r.xp, 0);

  const from = `${y}-01-01`;
  const to = `${y}-12-31`;
  const yearDays: { date: string; xp: number }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) yearDays.push({ date: d, xp: d > today ? 0 : xpOn(d) });
  const level = levels(yearDays.map((d) => d.xp));

  const history = Array.from({ length: 14 }, (_, i) => {
    const d = addDays(today, i - 13);
    return { date: d, xp: xpOn(d) };
  });
  const first = agg.days[0];
  const years: number[] = [];
  for (let yy = first ? Number(first.slice(0, 4)) : thisYear; yy <= thisYear; yy++) years.push(yy);
  const badges = await syncBadges(db, userId, agg, today);
  const yearActive = yearDays.filter((d) => d.xp > 0);

  return {
    today,
    year: y,
    years: years.includes(y) ? years : [...years, y].sort(),
    player: { ...player, longestStreak: longestRun(agg.days), firstDay: first ?? null },
    stats: {
      yearXp: yearActive.reduce((s, d) => s + d.xp, 0),
      activeDays: yearActive.length,
      bestDay: yearActive.reduce<{ date: string; xp: number } | null>((b, d) => (!b || d.xp > b.xp ? d : b), null),
    },
    history,
    activity: yearDays.map((d) => ({ ...d, level: level(d.xp) })),
    badges,
  };
}

/** Brings user_badges up to date and returns the catalogue with progress (used by Review too). */
export async function syncUserBadges(db: Db, userId: string, today: string) {
  return syncBadges(db, userId, await ledgerByDay(db, userId), today);
}
