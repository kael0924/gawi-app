// The reminder tick: find what's due for everyone, record it once in the bell, push it if on time.
// Safe to run from several processes at once: the unique occurrence key decides who sends.

import type { Db } from "@gawi/db";
import { and, eq, gte, inArray, isNotNull, isNull, lte, ne, or, schema, sql } from "@gawi/db";
import { formatPesos } from "@gawi/validation";
import { digestMail } from "../../emails/mails.tsx";
import type { DigestLine } from "../../emails/templates.tsx";
import { addDays, localDateOf, safeTimeZone, weekdayOf } from "../../lib/dates.ts";
import { sendMail } from "../../lib/mailer.ts";
import { occurrencesBetween } from "../../lib/recurrence.ts";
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
const EV = schema.calendarEvents;

/** Timed events push this long before they start. */
export const EVENT_LEAD_MINUTES = 30;
/** The morning email goes out from this local time (later if quiet hours end later), until noon. */
export const DIGEST_FROM = "07:00";
const DIGEST_UNTIL = "12:00";

const between = (col: Parameters<typeof gte>[0], a: string, b: string) => and(gte(col, a), lte(col, b));

/** Banned people get nothing (a ban with an end date lifts when it passes). */
const notBanned = (now: Date) =>
  or(isNull(U.banned), eq(U.banned, false), and(isNotNull(U.banExpires), lte(U.banExpires, now)));

const DEFAULTS = {
  reminders: true,
  bills: true,
  events: true,
  quietEnabled: true,
  quietFrom: "22:00",
  quietTo: "07:00",
};
type Settings = typeof DEFAULTS;

export type Due = {
  userId: string;
  workspaceId: string;
  kind: "reminder" | "bill" | "event";
  category: "reminders" | "bills" | "events";
  key: string;
  fireAt: Date;
  tz: string;
  payload: Omit<Payload, "tag">;
  /** Last check before sending (e.g. a tracker goal met since). */
  stillWanted?: () => Promise<boolean>;
};

export async function runDue(db: Db, now: Date, send: Sender | null) {
  // Separate, so a failure in one never stops the other.
  const [push, digests] = await Promise.allSettled([runPush(db, now, send), runDigest(db, now)]);
  if (push.status === "rejected") console.error(`[reminders] push run failed: ${errName(push.reason)}`);
  if (digests.status === "rejected") console.error(`[reminders] morning email run failed: ${errName(digests.reason)}`);
  return {
    ...(push.status === "fulfilled" ? push.value : { recorded: 0, pushed: 0, held: 0, off: 0 }),
    digests: digests.status === "fulfilled" ? digests.value : 0,
  };
}

const errName = (e: unknown) => (e instanceof Error ? e.name : "Error");
/** Most event notifications one person gets from one workspace in one run, so a busy shared workspace can't crowd out the others. */
export const EVENT_PUSH_CAP = 20;
/** Most lines in a morning email; the rest is "and N more". */
export const DIGEST_LINE_CAP = 20;

/** Days an event covers, from each occurrence's start through its last day, that fall in [from, to]. */
function eventDays(e: typeof EV.$inferSelect, from: string, to: string) {
  const span = e.endDate ? Math.max(0, daysBetween(e.startDate, e.endDate)) : 0;
  const starts = e.recurrence ? occurrencesBetween(e.recurrence, e.startDate, addDays(from, -span), to) : [e.startDate];
  return starts.filter((d) => !e.skipDates.includes(d)).map((start) => ({ start, last: addDays(start, span) }));
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Events anyone could need now: one-off ones near the window, and every repeating one (expanded later). */
function eventRowsQuery(db: Db, now: Date, lo: string, hi: string, userId?: string) {
  return (
    db
      .select({ ev: EV, userId: M.userId, tz: U.timezone })
      .from(EV)
      .innerJoin(M, eq(M.organizationId, EV.workspaceId))
      .innerJoin(U, and(eq(U.id, M.userId), notBanned(now)))
      .where(
        and(
          userId ? eq(M.userId, userId) : undefined,
          lte(EV.startDate, hi),
          or(isNotNull(EV.recurrence), gte(sql`coalesce(${EV.endDate}, ${EV.startDate})`, lo)),
        ),
      )
      // Stable order, so the same events win the budget every run.
      .orderBy(EV.startDate, EV.startTime, EV.id)
  );
}

async function runPush(db: Db, now: Date, send: Sender | null) {
  return deliver(db, now, send, await collectDue(db, now));
}

/**
 * Every reminder occurrence around now: for everyone (the tick), or for one person (the Mac app's forecast).
 * `aheadMs` is how far ahead calendar events are listed; the tick only needs what could go out soon.
 */
export async function collectDue(db: Db, now: Date, opts: { userId?: string; aheadMs?: number } = {}) {
  const mine = (col: Parameters<typeof eq>[0]) => (opts.userId ? eq(col, opts.userId) : undefined);
  const aheadMs = opts.aheadMs ?? MAX_LATE_MS;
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
    .where(and(mine(R.createdBy), eq(R.kind, "task"), ne(T.status, "done"), between(T.dueDate, lo, addDays(hi, 7))));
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
    .where(and(mine(R.createdBy), eq(R.kind, "tracker")));
  for (const r of trackerRows) {
    const tz = safeTimeZone(r.tz);
    const today = localDateOf(now, tz);
    // Tomorrow too, so the Mac app can see the next morning's ones coming; the tick ignores what isn't due yet.
    for (const day of [addDays(today, -1), today, addDays(today, 1)]) {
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
    .where(and(mine(M.userId), isNull(BL.archivedAt), between(BL.nextDue, lo, addDays(hi, 3))));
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
          body:
            b.type === "income"
              ? `${formatPesos(b.amount, { currency: b.currency })} expected ${before === 0 ? "today" : `in ${before} days`}`
              : `${formatPesos(b.amount)} ${before === 0 ? "due today" : `due in ${before} days`}`,
          url: "/money/bills",
        },
      });
    }
  }

  // Calendar events: every member of the workspace. Timed ones 30 minutes before, all-day ones at 9:00 AM on
  // the first day. The key carries the date and start time, so moving the event re-arms it.
  const perUser = new Map<string, number>();
  for (const r of await eventRowsQuery(db, now, lo, hi, opts.userId)) {
    const tz = safeTimeZone(r.tz);
    const e = r.ev;
    for (const { start } of eventDays(e, lo, hi)) {
      const budgetKey = `${r.userId} ${e.workspaceId}`;
      const n = perUser.get(budgetKey) ?? 0;
      if (n >= EVENT_PUSH_CAP) break;
      const timed = !e.allDay && !!e.startTime;
      const at = localToInstant(start, timed ? e.startTime! : DAY_TIME, tz);
      const fireAt = timed ? new Date(at.getTime() - EVENT_LEAD_MINUTES * 60_000) : at;
      if (fireAt < e.createdAt) continue;
      // Only what could go out now or soon; the rest waits for a later run.
      const ahead = fireAt.getTime() - now.getTime();
      if (ahead > aheadMs || -ahead > MAX_LATE_MS) continue;
      perUser.set(budgetKey, n + 1);
      const when = timed ? `Starts at ${time12(e.startTime!)}` : "All day today";
      due.push({
        userId: r.userId,
        workspaceId: e.workspaceId,
        kind: "event",
        category: "events",
        key: `event:${e.id}:${start}T${timed ? e.startTime : ""}`,
        fireAt,
        tz,
        payload: {
          title: e.title,
          body: e.location ? `${when} · ${e.location}` : when,
          url: `/calendar?view=agenda&date=${start}`,
        },
      });
    }
  }

  return due;
}

/**
 * Titles in the morning email can come from other members of a shared workspace, and the email goes out from
 * Gawi's domain: cut them short and break anything a mail client would turn into a link (a zero-width space
 * after every dot that isn't followed by a space, in any script, after "@" and inside "://"), so a title can't become
 * a clickable link.
 */
export const clip = (t: string) => {
  const short = t.length > 80 ? `${t.slice(0, 79)}…` : t;
  return short
    .replace(/:\/\//g, ":\u200b//")
    .replace(/[.\u3002\uff0e\uff61](?=\S)/gu, "$&\u200b")
    .replace(/[@\uff20]/gu, "$&\u200b");
};
type Line = DigestLine & { sort: string; mine: boolean };
/**
 * At most DIGEST_LINE_CAP lines. When there are more, the recipient's own items are kept first, so a busy shared
 * workspace can't push out their own plans; what's kept is shown in time order.
 */
const capped = (lines: Line[]): DigestLine[] => {
  const byTime = (a: Line, b: Line) => a.sort.localeCompare(b.sort) || a.title.localeCompare(b.title);
  const plain = (l: Line) => ({ when: l.when, title: l.title });
  if (lines.length <= DIGEST_LINE_CAP) return [...lines].sort(byTime).map(plain);
  const keep = [...lines]
    .sort((a, b) => Number(b.mine) - Number(a.mine) || byTime(a, b))
    .slice(0, DIGEST_LINE_CAP - 1)
    .sort(byTime);
  return [...keep.map(plain), { when: "", title: `and ${lines.length - keep.length} more in Gawi` }];
};
const dayTitle = (day: string) =>
  new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );
const hhmm = (at: Date, tz: string) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(at);

/**
 * The morning email: one per person per day, only on days with events or bills, only to confirmed addresses.
 * Sent from 7:00 AM local (or when quiet hours end, if later) until noon; the claim on digest_sent_on makes it
 * safe to run from overlapping ticks.
 */
export async function runDigest(db: Db, now: Date) {
  const utcToday = now.toISOString().slice(0, 10);
  const lo = addDays(utcToday, -1);
  const hi = addDays(utcToday, 1);
  const people = await db
    .select({ id: U.id, email: U.email, tz: U.timezone, s: S })
    .from(U)
    .leftJoin(S, eq(S.userId, U.id))
    .where(and(eq(U.emailVerified, true), notBanned(now), or(isNull(S.userId), eq(S.emailDigest, true))));
  // Whose morning it is right now, and which day that is for them.
  const due = new Map<string, { email: string; day: string }>();
  for (const p of people) {
    const tz = safeTimeZone(p.tz);
    const day = localDateOf(now, tz);
    if (p.s?.digestSentOn === day) continue;
    const quietEnd = (p.s?.quietEnabled ?? true) ? (p.s?.quietTo ?? DEFAULTS.quietTo) : DIGEST_FROM;
    const from = quietEnd > DIGEST_FROM && quietEnd < DIGEST_UNTIL ? quietEnd : DIGEST_FROM;
    const t = hhmm(now, tz);
    if (t >= from && t < DIGEST_UNTIL) due.set(p.id, { email: p.email, day });
  }
  if (!due.size) return 0;
  const ids = [...due.keys()];

  const events = new Map<string, Line[]>();
  for (const r of await eventRowsQuery(db, now, lo, hi)) {
    const who = due.get(r.userId);
    if (!who) continue;
    const e = r.ev;
    if (!eventDays(e, who.day, who.day).some((o) => o.start <= who.day && who.day <= o.last)) continue;
    const timed = !e.allDay && !!e.startTime;
    const list = events.get(r.userId) ?? [];
    list.push({
      when: timed ? time12(e.startTime!) : "All day",
      title: clip(e.title),
      sort: timed ? e.startTime! : "",
      mine: e.createdBy === r.userId,
    });
    events.set(r.userId, list);
  }
  const bills = new Map<string, Line[]>();
  const billRows = await db
    .select({ bill: BL, userId: M.userId })
    .from(BL)
    .innerJoin(M, eq(M.organizationId, BL.workspaceId))
    .where(and(isNull(BL.archivedAt), inArray(M.userId, ids), between(BL.nextDue, lo, hi)))
    .orderBy(BL.nextDue, BL.id);
  for (const r of billRows) {
    const who = due.get(r.userId);
    if (!who || r.bill.nextDue !== who.day) continue;
    const list = bills.get(r.userId) ?? [];
    list.push({
      when: formatPesos(r.bill.amount),
      title: clip(r.bill.name),
      sort: r.bill.name,
      mine: r.bill.createdBy === r.userId,
    });
    bills.set(r.userId, list);
  }

  let sent = 0;
  for (const [userId, who] of due) {
    const ev = events.get(userId) ?? [];
    const bl = bills.get(userId) ?? [];
    if (!ev.length && !bl.length) continue; // nothing on: no email, and nothing to claim
    const [claimed] = await db
      .insert(S)
      .values({ userId, digestSentOn: who.day })
      .onConflictDoUpdate({
        target: S.userId,
        set: { digestSentOn: who.day },
        setWhere: or(isNull(S.digestSentOn), ne(S.digestSentOn, who.day)),
      })
      .returning({ userId: S.userId });
    if (!claimed) continue; // another tick sent it
    if ((await sendMail(await digestMail(who.email, dayTitle(who.day), capped(ev), capped(bl)))).sent) sent++;
  }
  return sent;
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
