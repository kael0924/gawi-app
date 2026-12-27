// Reminders a person sets, their bell, their notification settings and their browsers.

import { and, count, type Db, desc, eq, gte, inArray, isNull, ne, or, schema, sql } from "@gawi/db";
import {
  isPushEndpoint,
  type notificationSettingsInput,
  PUSH_SUBSCRIPTIONS_PER_USER,
  type pushSubscriptionInput,
  REMINDERS_PER_TARGET,
  REMINDERS_PER_USER,
  type reminderInput,
} from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import type { Ctx } from "../../lib/ctx.ts";
import { safeTimeZone } from "../../lib/dates.ts";
import { liveSubscriptions, pushTo, type Sender } from "./push.ts";
import { deliverAt } from "./schedule.ts";

const R = schema.reminders;
const N = schema.notifications;
const PS = schema.pushSubscriptions;
const S = schema.notificationSettings;

/* ---------- Reminders (workspace-scoped, owned by whoever set them) ---------- */

export async function listReminders(ctx: Ctx, kind: string, targetId: string) {
  return ctx.db
    .select()
    .from(R)
    .where(
      and(eq(R.workspaceId, ctx.workspaceId), eq(R.createdBy, ctx.userId), eq(R.kind, kind), eq(R.targetId, targetId)),
    )
    .orderBy(R.offsetMinutes, R.time, R.createdAt);
}

export async function createReminder(ctx: Ctx, personal: boolean, input: z.infer<typeof reminderInput>) {
  if (input.kind === "tracker") {
    if (!personal) throw new HTTPException(403, { message: "Tracker reminders are for your Personal workspace" });
    const [t] = await ctx.db
      .select({ id: schema.trackerDefinitions.id })
      .from(schema.trackerDefinitions)
      .where(
        and(
          eq(schema.trackerDefinitions.id, input.targetId),
          eq(schema.trackerDefinitions.workspaceId, ctx.workspaceId),
        ),
      );
    if (!t) throw new HTTPException(404, { message: "Tracker not found" });
  } else {
    const [t] = await ctx.db
      .select({ id: schema.tasks.id })
      .from(schema.tasks)
      .where(and(eq(schema.tasks.id, input.targetId), eq(schema.tasks.workspaceId, ctx.workspaceId)));
    if (!t) throw new HTTPException(404, { message: "Task not found" });
  }
  // Only live reminders count: ones on finished tasks never fire again.
  const [mine] = await ctx.db
    .select({ n: count() })
    .from(R)
    .leftJoin(schema.tasks, and(eq(R.kind, "task"), eq(schema.tasks.id, R.targetId)))
    .where(and(eq(R.createdBy, ctx.userId), or(ne(R.kind, "task"), ne(schema.tasks.status, "done"))));
  if ((mine?.n ?? 0) >= REMINDERS_PER_USER) throw new HTTPException(409, { message: "You have too many reminders" });
  const here = await listReminders(ctx, input.kind, input.targetId);
  if (here.length >= REMINDERS_PER_TARGET)
    throw new HTTPException(409, { message: `Up to ${REMINDERS_PER_TARGET} reminders each` });
  const same = here.find((r) =>
    input.kind === "task"
      ? r.offsetMinutes === input.offsetMinutes
      : r.time === input.time && sameDays(r.days, input.days),
  );
  if (same) return same;
  const [row] = await ctx.db
    .insert(R)
    .values({
      workspaceId: ctx.workspaceId,
      createdBy: ctx.userId,
      kind: input.kind,
      targetId: input.targetId,
      ...(input.kind === "task"
        ? { offsetMinutes: input.offsetMinutes }
        : { time: input.time, days: input.days, onlyIfNotDone: input.onlyIfNotDone }),
    })
    .returning();
  return row!;
}

const sameDays = (a: number[], b: number[]) => a.length === b.length && a.every((d, i) => d === b[i]);

export async function deleteReminder(ctx: Ctx, id: string) {
  const rows = await ctx.db
    .delete(R)
    .where(and(eq(R.id, id), eq(R.workspaceId, ctx.workspaceId), eq(R.createdBy, ctx.userId)))
    .returning({ id: R.id });
  return rows.length > 0;
}

/** When a task or tracker goes, its reminders go with it (any owner). */
export async function deleteRemindersFor(db: Pick<Db, "delete">, kind: string, targetIds: string[]) {
  if (targetIds.length) await db.delete(R).where(and(eq(R.kind, kind), inArray(R.targetId, targetIds)));
}

/** Reminders move with a repeat: on to the next task when one is finished, back again on undo. */
export async function moveTaskReminders(db: Pick<Db, "update">, fromTaskIds: string[], toTaskId: string) {
  if (fromTaskIds.length)
    await db
      .update(R)
      .set({ targetId: toTaskId })
      .where(and(eq(R.kind, "task"), inArray(R.targetId, fromTaskIds)));
}

/* ---------- The bell (per user) ---------- */

/** Someone who has left a workspace stops seeing what came from it. */
const visible = (db: Db, userId: string) =>
  and(
    eq(N.userId, userId),
    or(
      isNull(N.workspaceId),
      inArray(
        N.workspaceId,
        db.select({ id: schema.member.organizationId }).from(schema.member).where(eq(schema.member.userId, userId)),
      ),
    ),
  );

export async function inbox(db: Db, userId: string) {
  const [items, [unread]] = await Promise.all([
    db
      .select({
        id: N.id,
        kind: N.kind,
        workspaceId: N.workspaceId,
        title: N.title,
        body: N.body,
        url: N.url,
        fireAt: N.fireAt,
        readAt: N.readAt,
      })
      .from(N)
      .where(visible(db, userId))
      .orderBy(desc(N.fireAt))
      .limit(30),
    db
      .select({ n: count() })
      .from(N)
      .where(and(visible(db, userId), isNull(N.readAt))),
  ]);
  return { items, unread: unread?.n ?? 0 };
}

/** How long after its time a reminder may still pop up in the desktop app (a Mac that was asleep, say). */
export const DESKTOP_WINDOW_MS = 2 * 3_600_000;

/**
 * Reminders for the Mac app to show as notifications, which polls this every minute while it runs (web push
 * can't reach it). The bell's unread ones whose delivery time, after quiet hours, is within the last two hours.
 * The app remembers what it has shown, so each appears once.
 */
export async function desktopDue(db: Db, userId: string, now = new Date()) {
  const [rows, settings, [u]] = await Promise.all([
    db
      .select({ id: N.id, kind: N.kind, title: N.title, body: N.body, url: N.url, fireAt: N.fireAt })
      .from(N)
      // Quiet hours can hold one back overnight, so look a day and a half back.
      .where(and(visible(db, userId), isNull(N.readAt), gte(N.fireAt, new Date(now.getTime() - 36 * 3_600_000))))
      .orderBy(desc(N.fireAt))
      .limit(50),
    getSettings(db, userId),
    db.select({ tz: schema.user.timezone }).from(schema.user).where(eq(schema.user.id, userId)),
  ]);
  const tz = safeTimeZone(u?.tz);
  return rows
    .map((r) => ({ ...r, at: r.kind === "test" ? r.fireAt : deliverAt(r.fireAt, tz, settings) }))
    .filter((r) => r.at <= now && now.getTime() - r.at.getTime() <= DESKTOP_WINDOW_MS)
    .slice(0, 10)
    .map(({ id, title, body, url, at }) => ({ id, title, body, url, at }));
}

export async function markRead(db: Db, userId: string, ids?: string[]) {
  await db
    .update(N)
    .set({ readAt: new Date() })
    .where(and(eq(N.userId, userId), isNull(N.readAt), ids?.length ? inArray(N.id, ids) : undefined));
}

/* ---------- Settings ---------- */

export async function getSettings(db: Db, userId: string) {
  const [s] = await db.select().from(S).where(eq(S.userId, userId));
  return {
    reminders: s?.reminders ?? true,
    bills: s?.bills ?? true,
    events: s?.events ?? true,
    emailDigest: s?.emailDigest ?? true,
    quietEnabled: s?.quietEnabled ?? true,
    quietFrom: s?.quietFrom ?? "22:00",
    quietTo: s?.quietTo ?? "07:00",
  };
}

export async function saveSettings(db: Db, userId: string, input: z.infer<typeof notificationSettingsInput>) {
  await db
    .insert(S)
    .values({ userId, ...input })
    .onConflictDoUpdate({ target: S.userId, set: input });
  return getSettings(db, userId);
}

/* ---------- Browsers ---------- */

export async function listSubscriptions(db: Db, userId: string) {
  return db
    .select({
      id: PS.id,
      endpoint: PS.endpoint,
      label: PS.label,
      createdAt: PS.createdAt,
      lastSuccessAt: PS.lastSuccessAt,
    })
    .from(PS)
    .where(eq(PS.userId, userId))
    .orderBy(desc(PS.createdAt));
}

export async function subscribe(
  db: Db,
  userId: string,
  sessionId: string,
  input: z.infer<typeof pushSubscriptionInput>,
) {
  return db.transaction(async (tx) => {
    // An endpoint belongs to one browser profile; if another account signed in there before, it moves here.
    await tx.delete(PS).where(eq(PS.endpoint, input.endpoint));
    const [n] = await tx.select({ n: count() }).from(PS).where(eq(PS.userId, userId));
    if ((n?.n ?? 0) >= PUSH_SUBSCRIPTIONS_PER_USER)
      throw new HTTPException(409, {
        message: `Push is on in ${PUSH_SUBSCRIPTIONS_PER_USER} browsers already. Turn one off first.`,
      });
    const [row] = await tx
      .insert(PS)
      .values({
        userId,
        sessionId,
        endpoint: input.endpoint,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        label: input.label,
      })
      .returning({ id: PS.id });
    return row!;
  });
}

export async function unsubscribe(db: Db, userId: string, endpoint: string) {
  await db.delete(PS).where(and(eq(PS.userId, userId), eq(PS.endpoint, endpoint)));
}

/** "Send a test": at most one every 30 seconds per person. */
export async function sendTest(db: Db, userId: string, send: Sender | null) {
  const [recent] = await db
    .select({ id: N.id })
    .from(N)
    .where(and(eq(N.userId, userId), eq(N.kind, "test"), sql`${N.createdAt} > now() - interval '30 seconds'`))
    .limit(1);
  if (recent) throw new HTTPException(429, { message: "Wait a few seconds before sending another test" });
  const now = new Date();
  const payload = { title: "Gawi", body: "This is how reminders look.", url: "/settings/notifications" };
  const [row] = await db
    .insert(N)
    .values({ userId, kind: "test", occurrenceKey: `test:${now.getTime()}`, fireAt: now, ...payload })
    .returning({ id: N.id });
  const subs = (await liveSubscriptions(db, [userId], now)).filter((s) => isPushEndpoint(s.endpoint));
  const pushed = send && subs.length ? await pushTo(db, send, subs, { ...payload, tag: row!.id }) : false;
  if (pushed) await db.update(N).set({ pushedAt: now }).where(eq(N.id, row!.id));
  return { pushed, browsers: subs.length };
}
