// A bill repeats by a rule ("FREQ=MONTHLY") or on dates the person picked, for loans like Moca Moca whose
// payments fall on uneven days (Jan 10, Jan 25, Feb 9...). Every place that moves or projects a bill's due
// date goes through here so both kinds behave the same.
import { describeRule, nextOccurrence, occurrencesBetween } from "../../lib/recurrence.ts";

export const CUSTOM = "CUSTOM";

type BillLike = { recurrence: string; dueDates: string[] | null };

const picked = (b: BillLike) => [...new Set(b.dueDates ?? [])].sort();

/** The due date after `due`, or null when there are no more. */
export function billNext(b: BillLike, due: string): string | null {
  if (b.recurrence === CUSTOM) return picked(b).find((d) => d > due) ?? null;
  return nextOccurrence(b.recurrence, due);
}

/** Due dates after `next` up to `to`, for the calendar's projected rows. */
export function billDatesBetween(b: BillLike, next: string, from: string, to: string, limit = 100): string[] {
  if (b.recurrence === CUSTOM)
    return picked(b)
      .filter((d) => d > next && d >= from && d <= to)
      .slice(0, limit);
  return occurrencesBetween(b.recurrence, next, from, to, limit);
}

export function billRepeatText(b: BillLike & { nextDue: string | null }): string {
  if (b.recurrence !== CUSTOM) return b.nextDue ? describeRule(b.recurrence) : "All paid, no more due dates";
  const left = b.nextDue ? picked(b).filter((d) => d >= b.nextDue!).length : 0;
  return left === 0 ? "Custom dates, none left" : left === 1 ? "Custom dates, 1 left" : `Custom dates, ${left} left`;
}
