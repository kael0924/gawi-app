import { and, asc, count, desc, eq, gte, isNull, lt, lte, ne, schema, sql } from "@gawi/db";
import type { DiaryEntryInput } from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import type { Ctx } from "../../lib/ctx.ts";
import { addDays } from "../../lib/dates.ts";
import { docText, sanitizeDoc } from "../../lib/tiptap.ts";
import { awardXp, getProgress, revokeXp, XP } from "../../lib/xp.ts";
import { dayValue } from "../trackers/logic.ts";

const D = schema.diaryEntries;
const XP_SOURCE = "diary";

function assertNotFuture(ctx: Ctx, date: string) {
  if (date > ctx.today) throw new HTTPException(400, { message: "You can't write a diary entry for a future day" });
}

/** Quiet reminders of what happened that day: tracker totals, calories eaten and tasks finished. Computed, never stored. */
async function factsFor(ctx: Ctx, date: string) {
  const T = schema.trackerDefinitions;
  const E = schema.trackerEntries;
  const rows = await ctx.db
    .select({
      trackerId: T.id,
      name: T.name,
      type: T.type,
      unit: T.unit,
      aggregation: T.aggregation,
      value: E.value,
      occurredAt: E.occurredAt,
      localDate: E.localDate,
    })
    .from(E)
    .innerJoin(T, eq(T.id, E.trackerId))
    .where(and(eq(E.workspaceId, ctx.workspaceId), eq(E.localDate, date)))
    .orderBy(asc(T.sortOrder), asc(T.name));
  const byTracker = new Map<string, typeof rows>();
  for (const r of rows) byTracker.set(r.trackerId, [...(byTracker.get(r.trackerId) ?? []), r]);
  const trackers = [...byTracker.values()].map((es) => {
    const t = es[0]!;
    return { name: t.name, type: t.type, unit: t.unit, value: dayValue(t, es) ?? 0 };
  });
  // Tasks done that day, across the user's workspaces (finishing a shared task is part of your day too).
  const [tasks] = await ctx.db
    .select({ n: count() })
    .from(schema.tasks)
    .where(
      and(
        eq(schema.tasks.completedBy, ctx.userId),
        sql`(${schema.tasks.completedAt} at time zone ${ctx.tz})::date = ${date}::date`,
      ),
    );
  // Calories live in Food logs, not tracker entries: the day's total, null when nothing was logged.
  const FL = schema.foodLogs;
  const [eaten] = await ctx.db
    .select({ n: count(), kcal: sql<number>`coalesce(sum(${FL.kcal}), 0)`.mapWith(Number) })
    .from(FL)
    .where(and(eq(FL.workspaceId, ctx.workspaceId), eq(FL.localDate, date), isNull(FL.deletedAt)));
  let calories: { kcal: number; goal: number | null } | null = null;
  if (eaten && eaten.n > 0) {
    const [settings] = await ctx.db
      .select({ goal: schema.foodSettings.calorieGoal })
      .from(schema.foodSettings)
      .where(eq(schema.foodSettings.workspaceId, ctx.workspaceId));
    calories = { kcal: Math.round(eaten.kcal), goal: settings?.goal ?? null };
  }
  return { trackers, tasksDone: tasks?.n ?? 0, calories };
}

const entryCols = {
  id: D.id,
  date: D.localDate,
  mood: D.mood,
  content: D.content,
  bodyText: D.bodyText,
  prompt: D.prompt,
  tags: D.tags,
  updatedAt: D.updatedAt,
};

async function findEntry(ctx: Ctx, date: string) {
  const [row] = await ctx.db
    .select(entryCols)
    .from(D)
    .where(and(eq(D.workspaceId, ctx.workspaceId), eq(D.localDate, date)));
  return row ?? null;
}

const shape = (row: NonNullable<Awaited<ReturnType<typeof findEntry>>>) => {
  const { bodyText, ...rest } = row;
  return { ...rest, words: (bodyText.match(/\S+/g) ?? []).length };
};

export async function getDay(ctx: Ctx, date: string) {
  assertNotFuture(ctx, date);
  const [entry, facts] = await Promise.all([findEntry(ctx, date), factsFor(ctx, date)]);
  return { date, isToday: date === ctx.today, entry: entry ? shape(entry) : null, facts };
}

const isEmpty = (mood: number | null, text: string) => mood === null && text.trim() === "";

/** Creates or updates the one entry for this day. Only today's entry earns XP; an emptied entry is removed. */
export async function saveDay(ctx: Ctx, date: string, input: DiaryEntryInput) {
  assertNotFuture(ctx, date);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Ctx["db"];
    const existing = await findEntry({ ...ctx, db }, date);
    const content =
      input.content !== undefined ? sanitizeDoc(input.content) : (existing?.content ?? sanitizeDoc({ type: "doc" }));
    const bodyText = input.content !== undefined ? docText(content) : (existing?.bodyText ?? "");
    const mood = input.mood !== undefined ? input.mood : (existing?.mood ?? null);
    const values = {
      mood,
      content,
      bodyText,
      prompt: input.prompt !== undefined ? input.prompt || null : (existing?.prompt ?? null),
      tags: input.tags !== undefined ? [...new Set(input.tags)] : (existing?.tags ?? []),
    };
    let xp = 0;
    // A day that still holds photos stays, even with no words or mood: clearing the text shouldn't lose them.
    const [photo] = existing
      ? await tx
          .select({ id: schema.files.id })
          .from(schema.files)
          .where(and(eq(schema.files.targetType, "diary"), eq(schema.files.targetId, existing.id)))
          .limit(1)
      : [];
    if (isEmpty(mood, bodyText) && !photo) {
      if (existing) await tx.delete(D).where(eq(D.id, existing.id));
      if (date === ctx.today) xp -= await revokeXp(tx, ctx.userId, XP_SOURCE, date);
      return { entry: null, xp, progress: xp ? await getProgress(db, ctx.userId, ctx.today) : null };
    }
    if (existing) await tx.update(D).set(values).where(eq(D.id, existing.id));
    else await tx.insert(D).values({ ...values, workspaceId: ctx.workspaceId, createdBy: ctx.userId, localDate: date });
    if (
      date === ctx.today &&
      (await awardXp(tx, {
        userId: ctx.userId,
        amount: XP.diary,
        sourceType: XP_SOURCE,
        sourceId: date,
        localDate: date,
      }))
    )
      xp += XP.diary;
    const row = await findEntry({ ...ctx, db }, date);
    return { entry: shape(row!), xp, progress: xp ? await getProgress(db, ctx.userId, ctx.today) : null };
  });
}

export async function deleteDay(ctx: Ctx, date: string) {
  return ctx.db.transaction(async (tx) => {
    const rows = await tx
      .delete(D)
      .where(and(eq(D.workspaceId, ctx.workspaceId), eq(D.localDate, date)))
      .returning({ id: D.id });
    if (rows.length && date === ctx.today) await revokeXp(tx, ctx.userId, XP_SOURCE, date);
    return rows[0]?.id ?? null;
  });
}

/** Mood and a one-line preview per day for the month calendar and list. */
export async function month(ctx: Ctx, ym: string) {
  const from = `${ym}-01`;
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const to = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const days = await ctx.db
    .select({ date: D.localDate, mood: D.mood, preview: sql<string>`left(${D.bodyText}, 140)` })
    .from(D)
    .where(and(eq(D.workspaceId, ctx.workspaceId), gte(D.localDate, from), lt(D.localDate, to)))
    .orderBy(asc(D.localDate));
  return { month: ym, today: ctx.today, days };
}

export async function search(ctx: Ctx, q: string) {
  const terms = q.match(/[\p{L}\p{N}]+/gu)?.slice(0, 8) ?? [];
  if (!terms.length) return [];
  const ts = terms.map((t) => `${t.toLowerCase()}:*`).join(" & ");
  return ctx.db
    .select({ date: D.localDate, mood: D.mood, preview: sql<string>`left(${D.bodyText}, 200)` })
    .from(D)
    .where(
      and(eq(D.workspaceId, ctx.workspaceId), sql`to_tsvector('simple', ${D.bodyText}) @@ to_tsquery('simple', ${ts})`),
    )
    .orderBy(desc(D.localDate))
    .limit(50);
}

/** The same calendar day in earlier years. */
export async function onThisDay(ctx: Ctx, date: string) {
  return ctx.db
    .select({ date: D.localDate, mood: D.mood, preview: sql<string>`left(${D.bodyText}, 200)`, tags: D.tags })
    .from(D)
    .where(
      and(
        eq(D.workspaceId, ctx.workspaceId),
        ne(D.localDate, date),
        lte(D.localDate, addDays(date, -300)),
        sql`to_char(${D.localDate}, 'MM-DD') = ${date.slice(5)}`,
      ),
    )
    .orderBy(desc(D.localDate))
    .limit(10);
}
