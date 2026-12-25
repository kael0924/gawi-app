// When a notification should go out. Pure: everything is resolved in the recipient's own timezone.
import { TZDate } from "@date-fns/tz";
import { addDays, localDateOf } from "../../lib/dates.ts";

/**
 * A due item pushes if the tick reaches it within this window; later than that it only goes in the bell.
 * 15 minutes for a once-a-minute tick. A scheduler that runs less often sets REMINDER_GRACE_MINUTES above its
 * worst gap between runs (Vercel Hobby schedules: every 15 minutes with up to 15 minutes of jitter, so 35).
 */
export const GRACE_MS = Math.max(1, Number(process.env.REMINDER_GRACE_MINUTES) || 15) * 60_000;
/** Older than this (after quiet hours) it's dropped: a reminder half a day late helps nobody. */
export const MAX_LATE_MS = 12 * 3_600_000;
/** Date-only tasks and bills are reminded at this local time. */
export const DAY_TIME = "09:00";

/** "2026-12-25" + "15:00" in a zone → the instant. A time skipped by DST moves forward, as clocks do. */
export function localToInstant(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [h, mi] = time.split(":").map(Number) as [number, number];
  return new Date(new TZDate(y, m - 1, d, h, mi, tz).getTime());
}

const hhmmOf = (at: Date, tz: string) => {
  const t = new TZDate(at.getTime(), tz);
  return `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
};

/** Whether a local "HH:MM" falls inside quiet hours, which may cross midnight (22:00 to 07:00). */
export function inQuiet(hhmm: string, from: string, to: string) {
  return from < to ? hhmm >= from && hhmm < to : hhmm >= from || hhmm < to;
}

export type Quiet = { quietEnabled: boolean; quietFrom: string; quietTo: string };

/** When something due at `fireAt` may actually be delivered: held until quiet hours end, never dropped. */
export function deliverAt(fireAt: Date, tz: string, q: Quiet): Date {
  if (!q.quietEnabled) return fireAt;
  const hhmm = hhmmOf(fireAt, tz);
  if (!inQuiet(hhmm, q.quietFrom, q.quietTo)) return fireAt;
  const day = localDateOf(fireAt, tz);
  // Crossing midnight and still in the evening part: quiet ends tomorrow morning.
  const endDay = q.quietFrom > q.quietTo && hhmm >= q.quietFrom ? addDays(day, 1) : day;
  return localToInstant(endDay, q.quietTo, tz);
}

export type Decision = "wait" | "push" | "inbox" | "skip";

/** wait: not yet (or quiet) · push: on time · inbox: missed the window, bell only · skip: too old. */
export function decide(now: Date, deliver: Date): Decision {
  const late = now.getTime() - deliver.getTime();
  if (late < 0) return "wait";
  if (late <= GRACE_MS) return "push";
  if (late <= MAX_LATE_MS) return "inbox";
  return "skip";
}

/** "Due at 3:00 PM", "Due in 1 hour", spoken the way a person would. */
export function offsetText(minutes: number, dateOnly: boolean) {
  if (dateOnly) {
    if (minutes < 1440) return "Due today";
    const days = Math.round(minutes / 1440);
    return days === 1 ? "Due tomorrow" : `Due in ${days} days`;
  }
  if (minutes === 0) return "Due now";
  if (minutes < 60) return `Due in ${minutes} minutes`;
  if (minutes < 1440) return `Due in ${minutes / 60 === 1 ? "1 hour" : `${Math.round(minutes / 60)} hours`}`;
  const days = Math.round(minutes / 1440);
  return days === 1 ? "Due tomorrow" : `Due in ${days} days`;
}

export const time12 = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
