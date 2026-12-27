// The Mac app's reminders. Web push can't reach an Electron app, so it fetches what's coming up, shows each one
// itself at its time, and asks once just before whether it's still wanted. Same rules as the reminder tick.

import { and, type Db, eq, gte, isNotNull, isNull, schema } from "@gawi/db";
import { collectDue, type Due } from "./run.ts";
import { deliverAt } from "./schedule.ts";
import { getSettings } from "./service.ts";

const N = schema.notifications;

/** How far ahead the app is told about reminders. It asks again every hour. */
export const DESKTOP_AHEAD_MS = 24 * 3_600_000;
/** How late a reminder may still pop up (a Mac that was asleep, say); older ones stay in the bell. */
export const DESKTOP_LATE_MS = 2 * 3_600_000;
/** How far ahead the last-moment check looks, for a Mac clock a little ahead of the server's. */
const CHECK_SLACK_MS = 10 * 60_000;
/** A test from Settings shows if the app hears of it within this long. */
const TEST_FRESH_MS = 10 * 60_000;

type Item = { key: string; title: string; body: string; url: string; at: Date };
const itemOf = (d: Due, at: Date): Item => ({
  key: d.key,
  title: d.payload.title,
  body: d.payload.body,
  url: d.payload.url ?? "/today",
  at,
});

/** Occurrences this person still wants, with the time each should show (after quiet hours). */
async function wanted(db: Db, userId: string, now: Date, aheadMs: number) {
  const [due, s, read] = await Promise.all([
    collectDue(db, now, { userId, aheadMs }),
    getSettings(db, userId),
    db
      .select({ key: N.occurrenceKey })
      .from(N)
      .where(and(eq(N.userId, userId), isNotNull(N.readAt), gte(N.fireAt, new Date(now.getTime() - 36 * 3_600_000)))),
  ]);
  const seen = new Set(read.map((r) => r.key)); // already read in the bell, here or on another device
  return due
    .filter((d) => s[d.category] && !seen.has(d.key))
    .map((d) => ({ d, at: deliverAt(d.fireAt, d.tz, s) }))
    .filter(({ at }) => now.getTime() - at.getTime() <= DESKTOP_LATE_MS && at.getTime() - now.getTime() <= aheadMs);
}

/** Reminders for the next 24 hours (and up to two hours late), soonest first. */
export async function desktopUpcoming(db: Db, userId: string, now = new Date()) {
  const [list, tests] = await Promise.all([
    wanted(db, userId, now, DESKTOP_AHEAD_MS),
    db
      .select({ key: N.occurrenceKey, title: N.title, body: N.body, url: N.url, at: N.fireAt })
      .from(N)
      .where(
        and(
          eq(N.userId, userId),
          eq(N.kind, "test"),
          isNull(N.readAt),
          gte(N.createdAt, new Date(now.getTime() - TEST_FRESH_MS)),
        ),
      ),
  ]);
  return [...list.map(({ d, at }) => itemOf(d, at)), ...tests]
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, 200);
}

/** Just before showing one: is it still wanted (task still open, tracker not yet logged, not read, setting on)? */
export async function desktopCheck(db: Db, userId: string, key: string, now = new Date()) {
  if (key.startsWith("test:")) {
    const [row] = await db
      .select({ title: N.title, body: N.body, url: N.url, readAt: N.readAt })
      .from(N)
      .where(and(eq(N.userId, userId), eq(N.kind, "test"), eq(N.occurrenceKey, key)));
    return row && !row.readAt
      ? { wanted: true, item: { title: row.title, body: row.body, url: row.url } }
      : { wanted: false };
  }
  const hit = (await wanted(db, userId, now, CHECK_SLACK_MS)).find(({ d }) => d.key === key);
  if (!hit || (hit.d.stillWanted && !(await hit.d.stillWanted()))) return { wanted: false };
  const { title, body, url } = itemOf(hit.d, hit.at);
  return { wanted: true, item: { title, body, url } };
}
