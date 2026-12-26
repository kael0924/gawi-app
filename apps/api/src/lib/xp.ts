// XP ledger (PLAN §7 game rules). Server-only. Each award is keyed by its source, so awarding twice is a no-op
// and undoing the action deletes the row (unticking takes the XP back).
import { and, type Db, eq, inArray, schema, sql } from "@gawi/db";
import { addDays } from "./dates.ts";

export const XP = {
  log: 5,
  task: 10,
  diary: 10,
  dailyGoal: 20,
  streakWeek: 25,
  goalStep: 20,
  /** A loan instalment or a payment on money you owe someone. */
  payment: 15,
  /** A loan or a debt you owed, paid in full. */
  paidOff: 100,
  goalDone: { small: 100, medium: 300, big: 750 },
} as const;

type Tx = Pick<Db, "insert" | "delete" | "select">;

export async function awardXp(
  db: Tx,
  e: { userId: string; amount: number; sourceType: string; sourceId: string; localDate: string },
) {
  const rows = await db.insert(schema.xpEvents).values(e).onConflictDoNothing().returning({ id: schema.xpEvents.id });
  if (rows.length > 0 && e.sourceType !== STREAK_SOURCE) await awardStreakWeek(db, e.userId, e.localDate);
  return rows.length > 0;
}

const STREAK_SOURCE = "streak";

/** XP per day for one user, oldest first. */
async function dayTotals(db: Pick<Db, "select">, userId: string) {
  const rows = await db
    .select({ d: schema.xpEvents.localDate, xp: sql<number>`coalesce(sum(${schema.xpEvents.amount}), 0)::int` })
    .from(schema.xpEvents)
    .where(eq(schema.xpEvents.userId, userId))
    .groupBy(schema.xpEvents.localDate)
    .orderBy(schema.xpEvents.localDate);
  return rows.map((r) => [r.d, r.xp] as const);
}

/**
 * +25 XP each time the streak reaches a multiple of 7 days (PLAN §7). Keyed by the day, so it is awarded once
 * however many things are logged that day.
 */
async function awardStreakWeek(db: Tx, userId: string, day: string) {
  const s = streakState(await dayTotals(db, userId), day);
  if (!s.activeToday || s.streak === 0 || s.streak % 7 !== 0) return;
  await db
    .insert(schema.xpEvents)
    .values({ userId, amount: XP.streakWeek, sourceType: STREAK_SOURCE, sourceId: day, localDate: day })
    .onConflictDoNothing();
}

/** Rest days (PLAN §7): one at level 8 and one every 14 streak days, up to 3 held. */
export const REST_DAYS = { level: 8, every: 14, max: 3 } as const;

/**
 * Replays the XP days to get the streak, rest days held and the days a rest day covered. A missed day uses a
 * rest day automatically when one is held, so the streak carries on (the covered day adds nothing to it).
 * Today never breaks the streak: the day isn't over. Worked out from the ledger, so nothing extra is stored.
 */
export function streakState(days: readonly (readonly [string, number])[], today: string) {
  const xpOn = new Map(days.filter(([d]) => d <= today));
  const first = days[0]?.[0];
  let run = 0;
  let best = 0;
  let held = 0;
  let total = 0;
  let level8 = false;
  const need = xpToReach(REST_DAYS.level);
  const used: string[] = [];
  if (first && first <= today)
    for (let d = first; d <= today; d = addDays(d, 1)) {
      const xp = xpOn.get(d);
      if (xp !== undefined) {
        run++;
        if (run % REST_DAYS.every === 0) held = Math.min(REST_DAYS.max, held + 1);
        total += xp;
        if (!level8 && total >= need) {
          level8 = true;
          held = Math.min(REST_DAYS.max, held + 1);
        }
      } else if (d !== today) {
        if (run > 0 && held > 0) {
          held--;
          used.push(d);
        } else run = 0;
      }
      best = Math.max(best, run);
    }
  return { streak: run, best, restDays: held, restUsed: used, activeToday: xpOn.has(today) };
}

/** Total XP needed to reach a level from zero. */
export function xpToReach(level: number) {
  let t = 0;
  for (let l = 1; l < level; l++) t += xpForNext(l);
  return t;
}

export async function revokeXp(db: Tx, userId: string, sourceType: string, sourceId: string) {
  const rows = await db
    .delete(schema.xpEvents)
    .where(
      and(
        eq(schema.xpEvents.userId, userId),
        eq(schema.xpEvents.sourceType, sourceType),
        eq(schema.xpEvents.sourceId, sourceId),
      ),
    )
    .returning({ amount: schema.xpEvents.amount });
  return rows.reduce((s, r) => s + r.amount, 0);
}

/** Logged entries per tracker per day that earn XP; more entries still count, they just don't add XP. */
export const LOG_XP_PER_TRACKER_PER_DAY = 3;

/**
 * Takes back XP earned *today* from these sources (any user). Only for sources whose ids are unique across
 * users (row uuids, `${trackerId}:${day}`); per-user keys like a diary date must use revokeXp with the user. Used when something is deleted, so
 * create → complete → delete can't be repeated for XP, while XP from earlier days stays earned.
 */
export async function revokeTodayXp(db: Tx, sourceType: string, sourceIds: string[], today: string) {
  if (sourceIds.length === 0) return 0;
  const rows = await db
    .delete(schema.xpEvents)
    .where(
      and(
        eq(schema.xpEvents.sourceType, sourceType),
        inArray(schema.xpEvents.sourceId, sourceIds),
        eq(schema.xpEvents.localDate, today),
      ),
    )
    .returning({ amount: schema.xpEvents.amount });
  return rows.reduce((s, r) => s + r.amount, 0);
}

/** XP needed to go from level n to n+1. Level 1-2 and 2-3 take 100, then +100 per level (L7 → 500, L8 → 600). */
export const xpForNext = (level: number) => (level <= 2 ? 100 : (level - 2) * 100);

export function levelFromXp(total: number) {
  let level = 1;
  let rest = total;
  while (rest >= xpForNext(level)) {
    rest -= xpForNext(level);
    level++;
  }
  return { level, into: rest, next: xpForNext(level) };
}

export async function getProgress(db: Db, userId: string, today: string) {
  const [tot] = await db
    .select({ total: sql<number>`coalesce(sum(${schema.xpEvents.amount}), 0)::int` })
    .from(schema.xpEvents)
    .where(eq(schema.xpEvents.userId, userId));
  const s = streakState(await dayTotals(db, userId), today);
  const [todayRow] = await db
    .select({ total: sql<number>`coalesce(sum(${schema.xpEvents.amount}), 0)::int` })
    .from(schema.xpEvents)
    .where(and(eq(schema.xpEvents.userId, userId), eq(schema.xpEvents.localDate, today)));
  const total = tot?.total ?? 0;
  return {
    totalXp: total,
    todayXp: todayRow?.total ?? 0,
    streak: s.streak,
    longestStreak: s.best,
    restDays: s.restDays,
    /** The latest day a rest day kept the streak going, shown once so the user knows why it survived. */
    restUsedOn: s.restUsed.at(-1) ?? null,
    ...levelFromXp(total),
  };
}
