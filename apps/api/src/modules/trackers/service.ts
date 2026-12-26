import { and, asc, count, desc, eq, gte, inArray, isNull, schema, sql } from "@gawi/db";
import type { EntryInput, EntryUpdate, TrackerInput } from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import { addDays, daysBetween, localDateOf } from "../../lib/dates.ts";
import { awardXp, getProgress, LOG_XP_PER_TRACKER_PER_DAY, revokeTodayXp, revokeXp, XP } from "../../lib/xp.ts";
import { deleteRemindersFor } from "../reminders/service.ts";
import { dayValue, type Entry, goalMet, hasDailyGoal, round, streak, thenVsNow } from "./logic.ts";

const T = schema.trackerDefinitions;
const E = schema.trackerEntries;

import type { Ctx } from "../../lib/ctx.ts";
import { syncGoals } from "../goals/service.ts";

export type { Ctx };

const dailyValues = (def: { aggregation: string }, entries: Entry[]) => {
  const byDay = new Map<string, Entry[]>();
  for (const e of entries) byDay.set(e.localDate, [...(byDay.get(e.localDate) ?? []), e]);
  const out = new Map<string, number>();
  for (const [d, es] of byDay) out.set(d, round(dayValue(def, es)!));
  return out;
};

export async function getDefinition(ctx: Ctx, id: string) {
  const [def] = await ctx.db
    .select()
    .from(T)
    .where(and(eq(T.id, id), eq(T.workspaceId, ctx.workspaceId)));
  return def ?? null;
}

export async function listTrackers(ctx: Ctx, opts: { includeArchived?: boolean } = {}) {
  const defs = await ctx.db
    .select()
    .from(T)
    .where(and(eq(T.workspaceId, ctx.workspaceId), opts.includeArchived ? undefined : isNull(T.archivedAt)))
    .orderBy(asc(T.sortOrder), asc(T.createdAt));
  if (!defs.length) return [];
  const since = addDays(ctx.today, -400);
  const entries = await ctx.db
    .select({ id: E.id, trackerId: E.trackerId, value: E.value, occurredAt: E.occurredAt, localDate: E.localDate })
    .from(E)
    .where(
      and(
        eq(E.workspaceId, ctx.workspaceId),
        inArray(
          E.trackerId,
          defs.map((d) => d.id),
        ),
        gte(E.localDate, since),
      ),
    );
  const week = daysBetween(addDays(ctx.today, -6), ctx.today);
  return defs.map((def) => {
    const mine = entries.filter((e) => e.trackerId === def.id);
    const values = dailyValues(def, mine);
    const todayValue = values.get(ctx.today) ?? null;
    const latestDay = [...values.keys()].sort().at(-1);
    return {
      ...def,
      today: todayValue,
      latest: latestDay ? { date: latestDay, value: values.get(latestDay)! } : null,
      dailyGoal: hasDailyGoal(def),
      goalMet: goalMet(def, todayValue),
      streak: streak(def, values, ctx.today),
      week: week.map((d) => ({ date: d, value: values.get(d) ?? null, met: goalMet(def, values.get(d) ?? null) })),
      /** Lets the UI undo today's check-in (habits) without another request. */
      todayEntryIds: mine.filter((e) => e.localDate === ctx.today).map((e) => e.id),
    };
  });
}

export async function createTracker(ctx: Ctx, input: TrackerInput) {
  const [row] = await ctx.db
    .insert(T)
    .values({ ...input, workspaceId: ctx.workspaceId, createdBy: ctx.userId })
    .returning();
  return row!;
}

export async function updateTracker(
  ctx: Ctx,
  id: string,
  patch: Partial<Pick<TrackerInput, "name" | "unit" | "goalValue" | "direction" | "schedule" | "days" | "quickAdd">> & {
    archived?: boolean;
  },
) {
  const { archived, ...rest } = patch;
  const [row] = await ctx.db
    .update(T)
    .set({ ...rest, ...(archived === undefined ? {} : { archivedAt: archived ? new Date() : null }) })
    .where(and(eq(T.id, id), eq(T.workspaceId, ctx.workspaceId)))
    .returning();
  return row ?? null;
}

export async function deleteTracker(ctx: Ctx, id: string) {
  return ctx.db.transaction(async (tx) => {
    // XP earned today from this tracker goes with it (otherwise create → log → delete repeats for XP).
    const todays = await tx
      .select({ id: E.id })
      .from(E)
      .where(and(eq(E.trackerId, id), eq(E.workspaceId, ctx.workspaceId), eq(E.localDate, ctx.today)));
    const rows = await tx
      .delete(T)
      .where(and(eq(T.id, id), eq(T.workspaceId, ctx.workspaceId)))
      .returning({ id: T.id });
    if (rows.length === 0) return false;
    await deleteRemindersFor(tx, "tracker", [id]);
    await revokeTodayXp(
      tx,
      "tracker_entry",
      todays.map((e) => e.id),
      ctx.today,
    );
    await revokeTodayXp(tx, "goal_met", [`${id}:${ctx.today}`], ctx.today);
    return true;
  });
}

export async function trackerDetail(
  ctx: Ctx,
  def: NonNullable<Awaited<ReturnType<typeof getDefinition>>>,
  q: { from?: string; to?: string; days?: number; baseline: string },
) {
  const all = await ctx.db
    .select({
      id: E.id,
      value: E.value,
      occurredAt: E.occurredAt,
      endedAt: E.endedAt,
      localDate: E.localDate,
      note: E.note,
      source: E.source,
    })
    .from(E)
    .where(and(eq(E.trackerId, def.id), eq(E.workspaceId, ctx.workspaceId)))
    .orderBy(desc(E.occurredAt));
  const values = dailyValues(def, all);
  const to = q.to ?? ctx.today;
  const from = q.from ?? addDays(to, -((q.days ?? 90) - 1));
  const firstDay = [...values.keys()].sort()[0];
  const baselineFrom =
    q.baseline === "first"
      ? (firstDay ?? ctx.today)
      : q.baseline === "year"
        ? `${ctx.today.slice(0, 4)}-01-01`
        : q.baseline;
  return {
    tracker: {
      ...def,
      dailyGoal: hasDailyGoal(def),
      streak: streak(def, values, ctx.today),
      today: values.get(ctx.today) ?? null,
    },
    series: daysBetween(from, to).map((d) => ({ date: d, value: values.get(d) ?? null })),
    entries: all.slice(0, 100),
    comparison: thenVsNow(def, values, baselineFrom),
    stats: {
      daysLogged: values.size,
      best: values.size ? Math.max(...values.values()) : null,
      average: values.size ? round([...values.values()].reduce((s, v) => s + v, 0) / values.size) : null,
    },
  };
}

/** Re-checks the daily goal for one day and awards or takes back the +20 XP. Today only (no XP for back-filled days). */
async function syncDailyGoalXp(ctx: Ctx, def: NonNullable<Awaited<ReturnType<typeof getDefinition>>>, day: string) {
  if (!hasDailyGoal(def) || day !== ctx.today) return 0;
  const es = await ctx.db
    .select({ value: E.value, occurredAt: E.occurredAt, localDate: E.localDate })
    .from(E)
    .where(and(eq(E.trackerId, def.id), eq(E.localDate, day)));
  const sourceId = `${def.id}:${day}`;
  if (goalMet(def, dayValue(def, es))) {
    const awarded = await awardXp(ctx.db, {
      userId: ctx.userId,
      amount: XP.dailyGoal,
      sourceType: "goal_met",
      sourceId,
      localDate: day,
    });
    return awarded ? XP.dailyGoal : 0;
  }
  return -(await revokeXp(ctx.db, ctx.userId, "goal_met", sourceId));
}

/** How many of today's entries for this tracker already earned log XP. */
async function logXpToday(ctx: Ctx, trackerId: string) {
  const [r] = await ctx.db
    .select({ n: count() })
    .from(schema.xpEvents)
    .innerJoin(E, sql`${E.id}::text = ${schema.xpEvents.sourceId}`)
    .where(
      and(
        eq(schema.xpEvents.sourceType, "tracker_entry"),
        eq(schema.xpEvents.localDate, ctx.today),
        eq(schema.xpEvents.userId, ctx.userId),
        eq(E.trackerId, trackerId),
      ),
    );
  return r?.n ?? 0;
}

export async function addEntry(
  ctx: Ctx,
  def: NonNullable<Awaited<ReturnType<typeof getDefinition>>>,
  input: EntryInput & { source?: string },
) {
  const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();
  const endedAt = input.endedAt ? new Date(input.endedAt) : null;
  // A sleep that ends in the morning counts toward the day you woke up.
  const localDate = localDateOf(endedAt ?? occurredAt, ctx.tz);
  const value = normalise(def, input.value);
  const [entry] = await ctx.db
    .insert(E)
    .values({
      workspaceId: ctx.workspaceId,
      createdBy: ctx.userId,
      trackerId: def.id,
      value,
      occurredAt,
      endedAt,
      localDate,
      note: input.note || null,
      source: input.source ?? "manual",
    })
    .returning();
  let xp = 0;
  if (localDate === ctx.today && (await logXpToday(ctx, def.id)) < LOG_XP_PER_TRACKER_PER_DAY) {
    if (
      await awardXp(ctx.db, {
        userId: ctx.userId,
        amount: XP.log,
        sourceType: "tracker_entry",
        sourceId: entry!.id,
        localDate,
      })
    )
      xp += XP.log;
  }
  xp += await syncDailyGoalXp(ctx, def, localDate);
  // A goal step linked to this tracker may now be reached.
  xp += await syncGoals(ctx);
  const progress = await getProgress(ctx.db, ctx.userId, ctx.today);
  return { entry: entry!, xp, progress };
}

/** Clamp a value to what the tracker type allows (yes/no is 0 or 1, a rating 1 to 10). */
function normalise(def: { type: string }, v: number) {
  if (def.type === "yes_no") return v > 0 ? 1 : 0;
  if (def.type === "rating") return Math.min(10, Math.max(1, Math.round(v)));
  return v;
}

/**
 * Fix a logged entry. Its day follows the new time, and the daily-goal XP of the old and new day is settled
 * again. The entry's own log XP stays as it was: editing can't earn it twice or take it away.
 */
export async function updateEntry(ctx: Ctx, entryId: string, input: EntryUpdate) {
  const [cur] = await ctx.db
    .select()
    .from(E)
    .where(and(eq(E.id, entryId), eq(E.workspaceId, ctx.workspaceId)));
  if (!cur) return null;
  const def = await getDefinition(ctx, cur.trackerId);
  if (!def) return null;
  const occurredAt = input.occurredAt ? new Date(input.occurredAt) : cur.occurredAt;
  const endedAt = input.endedAt === undefined ? cur.endedAt : input.endedAt ? new Date(input.endedAt) : null;
  if (endedAt && endedAt <= occurredAt) throw new HTTPException(400, { message: "End after it starts" });
  const localDate = localDateOf(endedAt ?? occurredAt, ctx.tz);
  if (localDate > ctx.today) throw new HTTPException(400, { message: "That date hasn't happened yet" });
  const [entry] = await ctx.db
    .update(E)
    .set({
      value: input.value === undefined ? cur.value : normalise(def, input.value),
      occurredAt,
      endedAt,
      localDate,
      note: input.note === undefined ? cur.note : input.note || null,
    })
    .where(eq(E.id, entryId))
    .returning();
  let xp = await syncDailyGoalXp(ctx, def, localDate);
  if (cur.localDate !== localDate) xp += await syncDailyGoalXp(ctx, def, cur.localDate);
  xp += await syncGoals(ctx);
  return { entry: entry!, xp, progress: await getProgress(ctx.db, ctx.userId, ctx.today) };
}

export async function deleteEntry(ctx: Ctx, entryId: string) {
  const [entry] = await ctx.db
    .delete(E)
    .where(and(eq(E.id, entryId), eq(E.workspaceId, ctx.workspaceId)))
    .returning();
  if (!entry) return null;
  let xp = -(await revokeXp(ctx.db, ctx.userId, "tracker_entry", entry.id));
  const def = await getDefinition(ctx, entry.trackerId);
  if (def) xp += await syncDailyGoalXp(ctx, def, entry.localDate);
  return { xp, progress: await getProgress(ctx.db, ctx.userId, ctx.today) };
}
