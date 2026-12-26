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
  return rows.length > 0;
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

/** Consecutive days with at least one XP-earning action, ending today (or yesterday if nothing yet today). */
export function streakFromDays(days: Set<string>, today: string) {
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export async function getProgress(db: Db, userId: string, today: string) {
  const [tot] = await db
    .select({ total: sql<number>`coalesce(sum(${schema.xpEvents.amount}), 0)::int` })
    .from(schema.xpEvents)
    .where(eq(schema.xpEvents.userId, userId));
  const dayRows = await db
    .selectDistinct({ d: schema.xpEvents.localDate })
    .from(schema.xpEvents)
    .where(and(eq(schema.xpEvents.userId, userId), sql`${schema.xpEvents.localDate} >= ${addDays(today, -400)}`));
  const [todayRow] = await db
    .select({ total: sql<number>`coalesce(sum(${schema.xpEvents.amount}), 0)::int` })
    .from(schema.xpEvents)
    .where(and(eq(schema.xpEvents.userId, userId), eq(schema.xpEvents.localDate, today)));
  const total = tot?.total ?? 0;
  return {
    totalXp: total,
    todayXp: todayRow?.total ?? 0,
    streak: streakFromDays(new Set(dayRows.map((r) => r.d)), today),
    ...levelFromXp(total),
  };
}
