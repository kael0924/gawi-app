// One calendar over events, tasks with due dates, bill due dates and loan installments (PLAN §7 Calendar).
// Repeating things are stored once and expanded here for the requested range only.

import { and, asc, eq, gte, isNotNull, isNull, lte, ne, or, schema, sql } from "@gawi/db";
import type { EventInput, EventUpdate } from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import type { Ctx } from "../../lib/ctx.ts";
import { addDays } from "../../lib/dates.ts";
import { describeRule, isValidRule, occurrencesBetween } from "../../lib/recurrence.ts";
import { billDatesBetween, billRepeatText } from "../money/bill-schedule.ts";
import { listLoans } from "../money/plans.ts";
import { holidayCountry, holidaysBetween } from "./holidays.ts";

const E = schema.calendarEvents;
/** Whole days from a to b. */
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const T = schema.tasks;
export const CALENDAR_MAX_ITEMS = 3000;
/** Each kind gets its own share of the items, so a flood of one can't hide the others. */
const BUDGET = { event: 2000, task: 400, bill: 300, loan: 300, holiday: 100 } as const;
/** Rows read per kind for one request, and events kept per workspace. */
const MAX_ROWS = 2000;
export const MAX_EVENTS_PER_WORKSPACE = 5000;
const BL = schema.moneyBills;

export type CalendarItem = {
  /** Unique per occurrence: kind:id:date */
  key: string;
  kind: "event" | "task" | "bill" | "loan" | "holiday";
  id: string;
  title: string;
  date: string;
  /** Last day of a multi-day event. */
  endDate: string | null;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  notes: string | null;
  repeatText: string | null;
  /** Tasks: done. */
  done: boolean;
  /** A future repeat of a task or bill that doesn't exist as its own row yet. */
  projected: boolean;
  /** Bills and loans, in centavos. */
  amount: number | null;
  overdue: boolean;
  /** Events: their label, e.g. "Salary". */
  tag: string | null;
  /** The amount's currency when it isn't pesos (recurring income in US$ or S$). */
  currency: string | null;
};

const base = (x: Partial<CalendarItem> & Pick<CalendarItem, "kind" | "id" | "title" | "date">): CalendarItem => ({
  key: `${x.kind}:${x.id}:${x.date}`,
  endDate: null,
  allDay: true,
  startTime: null,
  endTime: null,
  location: null,
  notes: null,
  repeatText: null,
  done: false,
  projected: false,
  amount: null,
  overdue: false,
  tag: null,
  currency: null,
  ...x,
});

type EventRow = typeof E.$inferSelect;

function eventView(e: EventRow) {
  return {
    id: e.id,
    title: e.title,
    notes: e.notes,
    location: e.location,
    startDate: e.startDate,
    endDate: e.endDate,
    allDay: e.allDay,
    startTime: e.startTime,
    endTime: e.endTime,
    recurrence: e.recurrence,
    repeatText: e.recurrence ? describeRule(e.recurrence) : null,
    skipDates: e.skipDates,
    tag: e.tag,
    createdBy: e.createdBy,
  };
}

function expandEvent(e: EventRow, from: string, to: string): CalendarItem[] {
  const span = e.endDate ? dayDiff(e.startDate, e.endDate) : 0;
  // A multi-day occurrence that starts before `from` can still reach into the range.
  const starts = e.recurrence ? occurrencesBetween(e.recurrence, e.startDate, addDays(from, -span), to) : [e.startDate];
  const skip = new Set(e.skipDates);
  return starts
    .filter((d) => !skip.has(d) && addDays(d, span) >= from && d <= to)
    .map((d) =>
      base({
        kind: "event",
        id: e.id,
        title: e.title,
        date: d,
        endDate: span ? addDays(d, span) : null,
        allDay: e.allDay,
        startTime: e.allDay ? null : e.startTime,
        endTime: e.allDay ? null : e.endTime,
        location: e.location,
        notes: e.notes,
        repeatText: e.recurrence ? describeRule(e.recurrence) : null,
        tag: e.tag,
      }),
    );
}

export async function listCalendar(ctx: Ctx, q: { from: string; to: string }) {
  const { from, to } = q;
  const items: CalendarItem[] = [];
  let truncated = false;
  const used = { event: 0, task: 0, bill: 0, loan: 0, holiday: 0 };
  /** Adds within the kind's share; returns false (and marks the answer truncated) once it's spent. */
  const push = (i: CalendarItem) => {
    if (used[i.kind] >= BUDGET[i.kind]) {
      truncated = true;
      return false;
    }
    used[i.kind]++;
    items.push(i);
    return true;
  };
  const spent = (k: keyof typeof used) => used[k] >= BUDGET[k];

  const events = await ctx.db
    .select()
    .from(E)
    .where(
      and(
        eq(E.workspaceId, ctx.workspaceId),
        lte(E.startDate, to),
        or(isNotNull(E.recurrence), gte(sql`coalesce(${E.endDate}, ${E.startDate})`, from)),
      ),
    )
    .orderBy(asc(E.startDate), asc(E.id))
    .limit(MAX_ROWS + 1);
  if (events.length > MAX_ROWS) truncated = true;
  for (const e of events.slice(0, MAX_ROWS)) {
    for (const i of expandEvent(e, from, to)) if (!push(i)) break;
    if (spent("event")) break;
  }

  const tasks = await ctx.db
    .select()
    .from(T)
    .where(
      and(
        eq(T.workspaceId, ctx.workspaceId),
        isNotNull(T.dueDate),
        lte(T.dueDate, to),
        // In range, or an open repeating task whose next repeats may land in range.
        or(gte(T.dueDate, from), and(isNotNull(T.recurrence), ne(T.status, "done"))),
      ),
    )
    .orderBy(asc(T.dueDate), asc(T.dueTime), asc(T.id))
    .limit(MAX_ROWS + 1);
  if (tasks.length > MAX_ROWS) truncated = true;
  for (const t of tasks.slice(0, MAX_ROWS)) {
    if (spent("task")) break;
    const due = t.dueDate!;
    const done = t.status === "done";
    const common = {
      kind: "task" as const,
      id: t.id,
      title: t.title,
      allDay: !t.dueTime,
      startTime: t.dueTime,
      notes: t.notes,
      repeatText: t.recurrence ? describeRule(t.recurrence) : null,
    };
    if (due >= from) push(base({ ...common, date: due, done, overdue: !done && due < ctx.today }));
    if (t.recurrence && !done && isValidRule(t.recurrence))
      for (const d of occurrencesBetween(t.recurrence, due, from, to, 100))
        if (d !== due && !push(base({ ...common, date: d, projected: true }))) break;
  }

  const bills = await ctx.db
    .select()
    .from(BL)
    .where(and(eq(BL.workspaceId, ctx.workspaceId), isNull(BL.archivedAt), isNotNull(BL.nextDue), lte(BL.nextDue, to)))
    .orderBy(asc(BL.nextDue), asc(BL.id))
    .limit(MAX_ROWS + 1);
  if (bills.length > MAX_ROWS) truncated = true;
  for (const b of bills.slice(0, MAX_ROWS)) {
    if (spent("bill")) break;
    const next = b.nextDue!;
    const common = {
      kind: "bill" as const,
      id: b.id,
      title: b.name,
      amount: b.amount,
      repeatText: billRepeatText(b),
      // Recurring income (salary) shows on its pay dates, tagged so it reads as money coming in.
      ...(b.type === "income" ? { tag: "Income" } : {}),
      ...(b.currency !== "PHP" ? { currency: b.currency } : {}),
    };
    if (next >= from) push(base({ ...common, date: next, overdue: next < ctx.today }));
    for (const d of billDatesBetween(b, next, from, to, 100))
      if (d !== next && !push(base({ ...common, date: d, projected: true }))) break;
  }

  for (const l of await listLoans(ctx)) {
    if (spent("loan")) break;
    for (const row of l.schedule.slice(l.paidCount)) {
      if (row.due > to) break;
      if (row.due < from) continue;
      push(
        base({
          kind: "loan",
          id: l.id,
          title: `${l.name} payment ${row.n} of ${l.schedule.length}`,
          date: row.due,
          amount: row.payment,
          projected: row.n !== l.paidCount + 1,
          overdue: row.due < ctx.today,
        }),
      );
    }
  }

  // Public holidays where the person's timezone points at one country. Read-only; never stored.
  const country = holidayCountry(ctx.tz);
  if (country)
    for (const h of holidaysBetween(country, from, to))
      if (
        !push(
          base({
            kind: "holiday",
            id: `${country}-${h.date}`,
            title: h.name,
            date: h.date,
            notes: h.note,
            tag: "Holiday",
          }),
        )
      )
        break;

  const order = { holiday: -1, event: 0, task: 1, bill: 2, loan: 3 };
  items.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      Number(!a.allDay) - Number(!b.allDay) ||
      (a.startTime ?? "").localeCompare(b.startTime ?? "") ||
      order[a.kind] - order[b.kind] ||
      a.title.localeCompare(b.title),
  );
  return { from, to, items, truncated };
}

async function eventRow(ctx: Ctx, id: string) {
  const [row] = await ctx.db
    .select()
    .from(E)
    .where(and(eq(E.id, id), eq(E.workspaceId, ctx.workspaceId)));
  return row ?? null;
}

export async function getEvent(ctx: Ctx, id: string) {
  const row = await eventRow(ctx, id);
  return row ? eventView(row) : null;
}

function normalise<T extends Partial<EventInput>>(e: T): T {
  const out = { ...e };
  if (out.recurrence === "") out.recurrence = null;
  if (out.tag !== undefined) out.tag = out.tag?.trim() || null;
  if (out.recurrence && !isValidRule(out.recurrence))
    throw new HTTPException(400, { message: "That repeat rule isn't supported" });
  if (out.allDay === true) {
    out.startTime = null;
    out.endTime = null;
  } else if (out.allDay === false) out.endDate = null;
  if (out.endDate && out.endDate === out.startDate) out.endDate = null;
  return out;
}

async function checkEventCap(db: Pick<Ctx["db"], "select">, workspaceId: string) {
  const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(E).where(eq(E.workspaceId, workspaceId));
  if ((n?.n ?? 0) >= MAX_EVENTS_PER_WORKSPACE)
    throw new HTTPException(409, { message: `A workspace can hold up to ${MAX_EVENTS_PER_WORKSPACE} events` });
}

export async function createEvent(ctx: Ctx, input: EventInput) {
  const v = normalise(input);
  await checkEventCap(ctx.db, ctx.workspaceId);
  const [row] = await ctx.db
    .insert(E)
    .values({
      workspaceId: ctx.workspaceId,
      createdBy: ctx.userId,
      title: v.title,
      notes: v.notes ?? null,
      location: v.location ?? null,
      startDate: v.startDate,
      endDate: v.endDate ?? null,
      allDay: v.allDay,
      startTime: v.startTime ?? null,
      endTime: v.endTime ?? null,
      recurrence: v.recurrence ?? null,
      tag: v.tag ?? null,
    })
    .returning();
  return eventView(row!);
}

/**
 * Saves changes to an event. With `on` and a repeating event, changes only that day: the day is skipped in the
 * series and saved as its own one-off event (the series keeps its pattern and its other days).
 */
export async function updateEvent(ctx: Ctx, id: string, patch: EventUpdate, on?: string) {
  const cur = await eventRow(ctx, id);
  if (!cur) return null;
  if (on && cur.recurrence) return detachDay(ctx, cur, patch, on);
  // Re-check the merged event, so a patch can't leave it with an end before its start.
  const merged = normalise({
    title: cur.title,
    notes: cur.notes,
    location: cur.location,
    startDate: cur.startDate,
    endDate: cur.endDate,
    allDay: cur.allDay,
    startTime: cur.startTime,
    endTime: cur.endTime,
    recurrence: cur.recurrence,
    tag: cur.tag,
    ...patch,
  });
  if (!merged.allDay && !merged.startTime) throw new HTTPException(400, { message: "Pick a start time" });
  if (merged.startTime && merged.endTime && merged.endTime <= merged.startTime)
    throw new HTTPException(400, { message: "End after it starts" });
  if (merged.endDate && (merged.endDate < merged.startDate || dayDiff(merged.startDate, merged.endDate) >= 31))
    throw new HTTPException(400, { message: "Check the end date" });
  // Skipped days only make sense against the same repeat pattern and start.
  const resetSkips = merged.recurrence !== cur.recurrence || merged.startDate !== cur.startDate;
  const [row] = await ctx.db
    .update(E)
    .set({ ...merged, ...(resetSkips ? { skipDates: [] } : {}) })
    .where(and(eq(E.id, id), eq(E.workspaceId, ctx.workspaceId)))
    .returning();
  return eventView(row!);
}

async function detachDay(ctx: Ctx, cur: typeof E.$inferSelect, patch: EventUpdate, on: string) {
  if (cur.skipDates.length >= 500)
    throw new HTTPException(400, { message: "Too many changed days; edit the event instead" });
  // Only a real, not-yet-changed day of the series can be split off, so repeats can't pile up copies.
  if (cur.skipDates.includes(on) || !occurrencesBetween(cur.recurrence!, cur.startDate, on, on, 1).includes(on))
    throw new HTTPException(400, { message: "That day isn't part of this repeat" });
  const span = cur.endDate ? dayDiff(cur.startDate, cur.endDate) : 0;
  const startDate = patch.startDate ?? on;
  const one = normalise({
    title: cur.title,
    notes: cur.notes,
    location: cur.location,
    allDay: cur.allDay,
    startTime: cur.startTime,
    endTime: cur.endTime,
    tag: cur.tag,
    ...patch,
    startDate,
    endDate: patch.endDate !== undefined ? patch.endDate : span ? addDays(startDate, span) : null,
    recurrence: null,
  });
  if (!one.allDay && !one.startTime) throw new HTTPException(400, { message: "Pick a start time" });
  if (one.startTime && one.endTime && one.endTime <= one.startTime)
    throw new HTTPException(400, { message: "End after it starts" });
  if (one.endDate && (one.endDate < one.startDate || dayDiff(one.startDate, one.endDate) >= 31))
    throw new HTTPException(400, { message: "Check the end date" });
  return ctx.db.transaction(async (tx) => {
    // Lock the series so two saves for the same day can't both pass the check above.
    const [locked] = await tx.select({ skipDates: E.skipDates }).from(E).where(eq(E.id, cur.id)).for("update");
    if (!locked || locked.skipDates.includes(on))
      throw new HTTPException(409, { message: "That day was already changed; refresh and try again" });
    await checkEventCap(tx, ctx.workspaceId);
    await tx
      .update(E)
      .set({ skipDates: [...locked.skipDates, on].sort() })
      .where(eq(E.id, cur.id));
    const [row] = await tx
      .insert(E)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        title: one.title,
        notes: one.notes ?? null,
        location: one.location ?? null,
        startDate: one.startDate,
        endDate: one.endDate ?? null,
        allDay: one.allDay,
        startTime: one.startTime ?? null,
        endTime: one.endTime ?? null,
        recurrence: null,
        tag: one.tag ?? null,
      })
      .returning();
    return eventView(row!);
  });
}

/** Without `on`, deletes the event; with `on`, skips that one day of a repeating event. */
export async function deleteEvent(ctx: Ctx, id: string, on?: string) {
  const cur = await eventRow(ctx, id);
  if (!cur) return false;
  if (on && cur.recurrence) {
    if (cur.skipDates.length >= 500)
      throw new HTTPException(400, { message: "Too many skipped days; edit the event instead" });
    if (!cur.skipDates.includes(on))
      await ctx.db
        .update(E)
        .set({ skipDates: [...cur.skipDates, on].sort() })
        .where(eq(E.id, id));
    return true;
  }
  await ctx.db.delete(E).where(and(eq(E.id, id), eq(E.workspaceId, ctx.workspaceId)));
  return true;
}
