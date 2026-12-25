// The reminder tick: find what's due for everyone, record it once in the bell, push it if on time.
// Safe to run from several processes at once: the unique occurrence key decides who sends.

import type { Db } from "@gawi/db";
import { and, eq, gte, inArray, isNotNull, isNull, lte, ne, or, schema } from "@gawi/db";
import { formatPesos } from "@gawi/validation";
import { addDays, localDateOf, safeTimeZone, weekdayOf } from "../../lib/dates.ts";
import { dayValue, goalMet, hasDailyGoal } from "../trackers/logic.ts";
import { liveSubscriptions, type Payload, pushTo, type Sender } from "./push.ts";
import {
  DAY_TIME,
  decide,
  deliverAt,
  localToInstant,
  MAX_LATE_MS,
  offsetText,
  type Quiet,
  time12,
} from "./schedule.ts";

const R = schema.reminders;
const N = schema.notifications;
const S = schema.notificationSettings;
const U = schema.user;
const M = schema.member;
const T = schema.tasks;
const TD = schema.trackerDefinitions;
const TE = schema.trackerEntries;
const BL = schema.moneyBills;

const between = (col: Parameters<typeof gte>[0], a: string, b: string) => and(gte(col, a), lte(col, b));

/** Banned people get nothing (a ban with an end date lifts when it passes). */
const notBanned = (now: Date) =>
  or(isNull(U.banned), eq(U.banned, false), and(isNotNull(U.banExpires), lte(U.banExpires, now)));

const DEFAULTS = { reminders: true, bills: true, quietEnabled: true, quietFrom: "22:00", quietTo: "07:00" };
type Settings = typeof DEFAULTS;

type Due = {
  userId: string;
  workspaceId: string;
  kind: "reminder" | "bill";
  category: "reminders" | "bills";
  key: string;
  fireAt: Date;
  tz: string;
  payload: Omit<Payload, "tag">;
  /** Last check before sending (e.g. a tracker goal met since). */
  stillWanted?: () => Promise<boolean>;
};

export async function runDue(db: Db, now: Date, send: Sender | null) {
  const utcToday = now.toISOString().slice(0, 10);
  // Every zone is within ±14 h of UTC, so ±2 days covers anyone's "today" and "yesterday".
  const lo = addDays(utcToday, -2);
  const hi = addDays(utcToday, 2);
  const due: Due[] = [];

  // Task reminders: the task must still be open and the owner still a member of its workspace.
  const taskRows = await db
    .select({
      id: R.id,
      userId: R.createdBy,
      workspaceId: R.workspaceId,
      offset: R.offsetMinutes,
      createdAt: R.createdAt,
      taskId: T.id,
      title: T.title,
      dueDate: T.dueDate,
      dueTime: T.dueTime,
      tz: U.timezone,
    })
    .from(R)
    .innerJoin(T, and(eq(T.id, R.targetId), eq(T.workspaceId, R.workspaceId)))
    .innerJoin(M, and(eq(M.organizationId, R.workspaceId), eq(M.userId, R.createdBy)))
    .innerJoin(U, and(eq(U.id, R.createdBy), notBanned(now)))
    .where(and(eq(R.kind, "task"), ne(T.status, "done"), between(T.dueDate, lo, addDays(hi, 7))));
  for (const r of taskRows) {
    const tz = safeTimeZone(r.tz);
    const at = localToInstant(r.dueDate!, r.dueTime ?? DAY_TIME, tz);
    const fireAt = new Date(at.getTime() - (r.offset ?? 0) * 60_000);
    if (fireAt < r.createdAt) continue; // set after the moment had passed
    due.push({
      userId: r.userId,
      workspaceId: r.workspaceId,
      kind: "reminder",
      category: "reminders",
      // Includes the due date/time, so moving the task re-arms the reminder.
      key: `task:${r.id}:${r.dueDate}T${r.dueTime ?? ""}`,
      fireAt,
      tz,
      payload: {
        title: r.title,
        body: r.dueTime && r.offset === 0 ? `Due now, ${time12(r.dueTime)}` : offsetText(r.offset ?? 0, !r.dueTime),
        url: `/tasks?task=${r.taskId}`,
      },
    });
  }

  // Tracker reminders: personal workspace, tracker not archived, at a time of day on chosen weekdays.
  const trackerRows = await db
    .select({
      id: R.id,
      userId: R.createdBy,
      workspaceId: R.workspaceId,
      time: R.time,
      days: R.days,
      onlyIfNotDone: R.onlyIfNotDone,
      createdAt: R.createdAt,
      def: TD,
      tz: U.timezone,
    })
    .from(R)
    .innerJoin(TD, and(eq(TD.id, R.targetId), eq(TD.workspaceId, R.workspaceId), isNull(TD.archivedAt)))
    .innerJoin(M, and(eq(M.organizationId, R.workspaceId), eq(M.userId, R.createdBy)))
    .innerJoin(U, and(eq(U.id, R.createdBy), notBanned(now)))
    .where(eq(R.kind, "tracker"));
  for (const r of trackerRows) {
    const tz = safeTimeZone(r.tz);
    const today = localDateOf(now, tz);
    for (const day of [addDays(today, -1), today]) {
      if (r.days.length && !r.days.includes(weekdayOf(day))) continue;
      const fireAt = localToInstant(day, r.time ?? DAY_TIME, tz);
      if (fireAt < r.createdAt) continue;
      due.push({
        userId: r.userId,
        workspaceId: r.workspaceId,
        kind: "reminder",
        category: "reminders",
        key: `tracker:${r.id}:${day}`,
        fireAt,
        tz,
        payload: { title: r.def.name, body: `Time to log ${r.def.name.toLowerCase()}`, url: `/trackers/${r.def.id}` },
        stillWanted: r.onlyIfNotDone ? async () => !(await doneOn(db, r.def, day)) : undefined,
      });
    }
  }

  // Bills: every member of the workspace, 3 days before and on the due day at 9:00 AM their time.
  const billRows = await db
    .select({ bill: BL, userId: M.userId, tz: U.timezone })
    .from(BL)
    .innerJoin(M, eq(M.organizationId, BL.workspaceId))
    .innerJoin(U, and(eq(U.id, M.userId), notBanned(now)))
    .where(and(isNull(BL.archivedAt), between(BL.nextDue, lo, addDays(hi, 3))));
  for (const r of billRows) {
    const tz = safeTimeZone(r.tz);
    const b = r.bill;
    for (const before of [3, 0]) {
      const fireAt = localToInstant(addDays(b.nextDue!, -before), DAY_TIME, tz);
      if (fireAt < b.createdAt) continue;
      due.push({
        userId: r.userId,
        workspaceId: b.workspaceId,
        kind: "bill",
        category: "bills",
        key: `bill:${b.id}:${b.nextDue}:${before}`,
        fireAt,
        tz,
        payload: {
          title: b.name,
          body: `${formatPesos(b.amount)} ${before === 0 ? "due today" : `due in ${before} days`}`,
          url: "/money/bills",
        },
      });
    }
  }

  return deliver(db, now, send, due);
}

/** Whether a tracker counts as done on a day: daily goal met, or anything logged when there's no daily goal. */
async function doneOn(db: Db, def: typeof TD.$inferSelect, day: string) {
  const entries = await db
    .select({ value: TE.value, occurredAt: TE.occurredAt, localDate: TE.localDate })
    .from(TE)
    .where(and(eq(TE.trackerId, def.id), eq(TE.localDate, day)));
  const v = dayValue(def, entries);
  return hasDailyGoal(def) ? goalMet(def, v) : v !== null;
}

async function deliver(db: Db, now: Date, send: Sender | null, due: Due[]) {
  const counts = { recorded: 0, pushed: 0, held: 0, off: 0 };
  if (!due.length) return counts;
  const users = [...new Set(due.map((d) => d.userId))];
  const settings = new Map<string, Settings>(
    (await db.select().from(S).where(inArray(S.userId, users))).map((s) => [s.userId, s]),
  );
  const subs = send ? await liveSubscriptions(db, users, now) : [];
  // What's already in the bell, so a minute-by-minute tick doesn't rewrite it.
  const since = new Date(now.getTime() - MAX_LATE_MS - 24 * 3_600_000);
  const existing = new Map(
    (
      await db
        .select({ id: N.id, userId: N.userId, key: N.occurrenceKey, pushedAt: N.pushedAt })
        .from(N)
        .where(and(inArray(N.userId, users), gte(N.fireAt, since)))
    ).map((r) => [`${r.userId} ${r.key}`, r]),
  );

  for (const d of due) {
    if (now < d.fireAt) continue;
    const s = settings.get(d.userId) ?? DEFAULTS;
    if (!s[d.category]) {
      counts.off++;
      continue;
    }
    // The bell shows it at its own time; push waits out quiet hours. Each has its own cut-off.
    const inBell = now.getTime() - d.fireAt.getTime() <= MAX_LATE_MS;
    const pushNow = decide(now, deliverAt(d.fireAt, d.tz, s as Quiet)) === "push";
    let row = existing.get(`${d.userId} ${d.key}`);
    if (row?.pushedAt) continue; // all done
    if (row && !pushNow) {
      counts.held++; // in the bell; push is waiting for quiet hours to end (or its window passed)
      continue;
    }
    if (!row && !inBell && !pushNow) continue; // too old for either
    if (d.stillWanted && !(await d.stillWanted())) continue;
    if (!row) {
      const [ins] = await db
        .insert(N)
        .values({
          userId: d.userId,
          workspaceId: d.workspaceId,
          kind: d.kind,
          occurrenceKey: d.key,
          fireAt: d.fireAt,
          ...d.payload,
        })
        .onConflictDoNothing()
        .returning({ id: N.id });
      if (!ins) continue; // another process recorded it this instant; it handles the push
      row = { id: ins.id, userId: d.userId, key: d.key, pushedAt: null };
      counts.recorded++;
    }
    if (!pushNow || !send) continue;
    // Claim the push. Only the process whose update lands sends it.
    const [claimed] = await db
      .update(N)
      .set({ pushedAt: now })
      .where(and(eq(N.id, row.id), isNull(N.pushedAt)))
      .returning({ id: N.id });
    if (!claimed) continue;
    const mine = subs.filter((x) => x.userId === d.userId);
    if (mine.length && (await pushTo(db, send, mine, { ...d.payload, tag: row.id }))) counts.pushed++;
    // Nobody received it (no browser, or the push service failed): leave it unpushed so a retry can try.
    else await db.update(N).set({ pushedAt: null }).where(eq(N.id, row.id));
  }
  return counts;
}
